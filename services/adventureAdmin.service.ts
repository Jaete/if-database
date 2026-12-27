import { Types } from 'mongoose';
import { connectDB } from '../lib/db';
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import User from '../db/users/users';
import type {
  AdventureLootStatus,
  AdventureStatus,
  AdventureXpStatus,
  IAdventure,
} from '../db/adventures/adventure';
import type {
  AdventureLogAction,
  AdventureLogVia,
  IAdventureLogChange,
} from '../db/adventureLogs/adventureLog';
import {
  buildAdventureListQuery,
  compareByAttention,
  deleteBlocker,
  parseTopicId,
  parseTopicRef,
  sanitizeAdventureTitle,
  type IAdventureListInput,
} from '../lib/adventure';
import { payoutState } from '../lib/adventureFormat';
import { ROLES, canManageAdventures, canNarrate } from '../lib/roles';
import { getAuthorizedSession } from './auth.service';
import {
  listAdventureLogs,
  recordAdventureLog,
  type IAdventureLogView,
} from './adventureLog.service';
import {
  AdventureError,
  FORUM_BASE,
  SHEET_SELECT,
  addParticipant,
  toWatcherViews,
  type IAdventureWatcherView,
  ensureIndexes,
  findDoc,
  isDuplicateKey,
  lineStatus,
  listCandidates,
  isNonTopicTitle,
  readTopicTitle,
  reopenAdventure,
  removeParticipant,
  requireAdventure,
  retryFailedPayouts,
  toLedgerView,
  toPublic,
  toRoundsView,
  type IAdventureActor,
  type IAdventureRoundView,
  type ICandidate,
  type ILedgerEntryView,
  type IFinishSummary,
  type IPublicSheet,
  type ISheetDoc,
} from './adventure.service';
import {
  addWatchers,
  removeWatcher,
  searchPlayers,
  type IPlayerSearchResult,
} from './adventureWatchers.service';

// ── Types ────────────────────────────────────────────────

/** Who may read: an admin, linked to the forum or not. */
export type IAdventureReader = Pick<IAdventureActor, 'role'> &
  Partial<Pick<IAdventureActor, 'username' | 'forumUserId'>>;

export type AppAdventureActorReason = 'anonymous' | 'denied' | 'unlinked';

export interface IAppAdventureSession {
  username: string;
  role: string;
  forumUserId?: number;
  avatarUrl?: string;
}

export interface IResolvedAppActor {
  /** Present only when the caller is an admin AND linked to the forum. */
  actor: IAdventureActor | null;
  /** Present for every admin (may read even when unlinked). */
  session: IAppAdventureSession | null;
  reason?: AppAdventureActorReason;
}

export interface IAdventurePortrait {
  playerId: string;
  name: string;
  image?: string;
  icon?: string;
}

export interface IAdventureSummary {
  forumTopicId: number;
  topicTitle?: string;
  topicUrl: string;
  narrator: { forumUserId: number; username: string };
  status: AdventureStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  participantCount: number;
  xp: { granted: number; failed: number; pending: number };
  xpGrantedTotal: number;
  portraits: IAdventurePortrait[];
}

export interface IAdventureListCounts {
  active: number;
  finished: number;
  xpPending: number;
  xpFailed: number;
}

export interface IAdventureList {
  items: IAdventureSummary[];
  total: number;
  page: number;
  limit: number;
  counts: IAdventureListCounts;
}

export type AdventureSheetState = 'ok' | 'unapproved' | 'missing';

export interface IAdventureAdminParticipant {
  playerId: string;
  sheet: IPublicSheet | null;
  sheetState: AdventureSheetState;
  addedAt: string;
  addedBy: { forumUserId: number; username?: string };
  xpAwarded?: number;
  xpStatus?: AdventureXpStatus;
  xpError?: string;
  xpPendingSince?: string;
  lootStatus?: AdventureLootStatus;
  lootError?: string;
  gilAwarded?: number;
  itemsAwarded?: { itemId: string; name: string; qty: number }[];
}

/** A log entry, with the sheet's name resolved when it concerns a participant. */
export interface IAdventureAdminLog extends IAdventureLogView {
  playerName?: string;
}

/** How many log entries the detail view carries. */
export const ADVENTURE_LOG_LIMIT = 20;

export interface IAdventureAdminView {
  forumTopicId: number;
  topicTitle?: string;
  topicUrl: string;
  status: AdventureStatus;
  createdAt: string;
  /** Doubles as the version for `expectedUpdatedAt`. */
  updatedAt: string;
  finishedAt?: string;
  narrator: {
    forumUserId: number;
    username: string;
    linked: boolean;
    role?: string;
  };
  finishedBy?: { forumUserId: number; username?: string };
  participants: IAdventureAdminParticipant[];
  /** Players without a sheet: post alerts only. */
  watchers: IAdventureWatcherView[];
  /** Reason the adventure cannot be deleted right now, or null. */
  deleteBlocker: string | null;
  /** Finished, with no XP in flight: the admin may reopen it. */
  canReopen: boolean;
  /** Any payout (XP or items/gil) still in flight. */
  hasPendingXp: boolean;
  /** Any payout (XP or items/gil) that failed and needs a retry. */
  hasFailedXp: boolean;
  /** Ledger entries made during the adventure (read only here). */
  ledger: ILedgerEntryView[];
  /** Every finish, with origins and errors (oldest first). */
  rounds: IAdventureRoundView[];
  /** Audit trail, newest first (last ADVENTURE_LOG_LIMIT entries). */
  logs: IAdventureAdminLog[];
}

export interface INarratorOption {
  forumUserId: number | null;
  username: string;
  role: string;
  avatarUrl?: string;
  linked: boolean;
}

export interface ITopicPreview {
  forumTopicId: number;
  title: string | null;
  exists: boolean;
  existingAdventure?: {
    forumTopicId: number;
    topicTitle?: string;
    narratorUsername: string;
  };
}

export interface ICreateAdventureAdminInput {
  topic: unknown;
  title?: string | null;
  narratorForumUserId: number;
}

export interface IUpdateAdventureAdminInput {
  /** New title; null or empty removes it. */
  title?: string | null;
  refreshTitle?: true;
  narratorForumUserId?: number;
  /** `updatedAt` the screen read (ISO); a different one is a conflict. */
  expectedUpdatedAt?: string;
}

export interface IRetryXpAdminResult {
  summary: Pick<IFinishSummary, 'lines' | 'failed'>;
  view: IAdventureAdminView;
}

// ── Guards ───────────────────────────────────────────────

const NEEDS_ADMIN = 'Só um admin pode gerir aventuras pelo app.';

function requireReader(actor: IAdventureReader | null | undefined) {
  if (!actor || !canManageAdventures(actor.role)) {
    throw new AdventureError(NEEDS_ADMIN, 403);
  }
}

function requireWriter(
  actor: IAdventureActor | null | undefined
): asserts actor is IAdventureActor {
  requireReader(actor);
  if (typeof actor!.forumUserId !== 'number') {
    throw new AdventureError(
      'Vincule a sua conta ao fórum para alterar aventuras.',
      403
    );
  }
}

const iso = (d: Date | string) => new Date(d).toISOString();
const topicUrl = (id: number) => `${FORUM_BASE}/t${id}-`;
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Who is calling from the app. Admins may read unlinked; only linked write. */
export async function resolveAppAdventureActor(): Promise<IResolvedAppActor> {
  const session = await getAuthorizedSession();
  if (!session) return { actor: null, session: null, reason: 'anonymous' };
  if (!canManageAdventures(session.role)) {
    return { actor: null, session: null, reason: 'denied' };
  }
  const view: IAppAdventureSession = {
    username: session.username,
    role: session.role,
    ...(typeof session.forumUserId === 'number'
      ? { forumUserId: session.forumUserId }
      : {}),
    ...(session.avatarUrl ? { avatarUrl: session.avatarUrl } : {}),
  };
  if (typeof session.forumUserId !== 'number') {
    return { actor: null, session: view, reason: 'unlinked' };
  }
  return {
    actor: {
      username: session.username,
      forumUserId: session.forumUserId,
      role: session.role,
    },
    session: view,
  };
}

// ── List ─────────────────────────────────────────────────

type ListQuery = ReturnType<typeof buildAdventureListQuery>;

/**
 * Most adventures the 'attention' sort ranks in memory. It has to read every
 * match to rank by the participants' XP state, so this keeps a huge filter
 * from loading the whole collection. Past the cap, the rest follow in
 * newest-first order after the ranked ones.
 */
export const ATTENTION_SORT_CAP = 2000;

/** One page of adventures; the 'attention' sort ranks in memory (derived key). */
export async function fetchPage(
  query: ListQuery,
  cap: number = ATTENTION_SORT_CAP
): Promise<IAdventure[]> {
  if (!query.attention) {
    return Adventure.find(query.filter)
      .collation({ locale: 'pt', strength: 2 })
      .sort(query.sort)
      .skip(query.skip)
      .limit(query.limit)
      .lean<IAdventure[]>();
  }
  const ranked = await Adventure.find(query.filter)
    .select('status createdAt participants.xpStatus participants.lootStatus')
    .sort({ createdAt: -1, _id: -1 })
    .limit(cap)
    .lean<IAdventure[]>();
  const ids = ranked
    .sort(compareByAttention)
    .slice(query.skip, query.skip + query.limit)
    .map((a) => a._id);
  const docs = ids.length
    ? await Adventure.find({ _id: { $in: ids } }).lean<IAdventure[]>()
    : [];
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const page = ids.flatMap((id) => byId.get(String(id)) ?? []);
  const missing = query.limit - page.length;
  if (missing <= 0 || ranked.length < cap) return page;
  // The page reaches past the ranked set: continue with the unranked tail.
  const tail = await Adventure.find(query.filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(Math.max(query.skip, cap))
    .limit(missing)
    .lean<IAdventure[]>();
  return [...page, ...tail];
}

export async function listAdventures(
  input: IAdventureListInput,
  actor: IAdventureReader | null
): Promise<IAdventureList> {
  requireReader(actor);
  await connectDB();
  const safe: IAdventureListInput =
    input && typeof input === 'object' ? { ...input } : {};

  const q = typeof safe.q === 'string' ? safe.q.trim().slice(0, 200) : '';
  if (q && !/^\d{1,15}$/.test(q)) {
    const sheets = await PlayerModel.find({
      name: new RegExp(escapeRegex(q), 'i'),
    })
      .select('_id')
      .limit(200)
      .lean<{ _id: Types.ObjectId }[]>();
    safe.playerIds = sheets.map((s) => String(s._id));
  }
  const query = buildAdventureListQuery(safe);

  const [total, docs, active, finished, xpPending, xpFailed] =
    await Promise.all([
      Adventure.countDocuments(query.filter),
      fetchPage(query),
      Adventure.countDocuments({ status: 'active' }),
      Adventure.countDocuments({ status: 'finished' }),
      Adventure.countDocuments({
        $or: [
          { 'participants.xpStatus': 'pending' },
          { 'participants.lootStatus': 'pending' },
        ],
      }),
      Adventure.countDocuments({
        $or: [
          { 'participants.xpStatus': 'failed' },
          { 'participants.lootStatus': 'failed' },
        ],
      }),
    ]);

  // One sheet query for the whole page (first three of each adventure).
  const portraitIds = docs.flatMap((a) =>
    a.participants.slice(0, 3).map((p) => p.playerId)
  );
  const sheets = portraitIds.length
    ? new Map(
        (
          await PlayerModel.find({ _id: { $in: portraitIds } })
            .select(SHEET_SELECT)
            .lean<ISheetDoc[]>()
        ).map((d) => [String(d._id), d])
      )
    : new Map<string, ISheetDoc>();

  const items = docs.map((a): IAdventureSummary => {
    // A participant's state covers both payouts (XP and items/gil): the worst
    // one wins, so a failed loot shows even when the XP went through.
    const count = (s: AdventureXpStatus) =>
      a.participants.filter((p) => payoutState(p) === s).length;
    const portraits = a.participants.slice(0, 3).flatMap((p) => {
      const sheet = sheets.get(String(p.playerId));
      if (!sheet) return [];
      const pub = toPublic(sheet);
      return [
        {
          playerId: pub._id,
          name: pub.name,
          ...(pub.image ? { image: pub.image } : {}),
          ...(pub.icon ? { icon: pub.icon } : {}),
        },
      ];
    });
    return {
      forumTopicId: a.forumTopicId,
      ...(a.topicTitle ? { topicTitle: a.topicTitle } : {}),
      topicUrl: topicUrl(a.forumTopicId),
      narrator: {
        forumUserId: a.narratorForumUserId,
        username: a.narratorUsername,
      },
      status: a.status,
      createdAt: iso(a.createdAt),
      updatedAt: iso(a.updatedAt),
      ...(a.finishedAt ? { finishedAt: iso(a.finishedAt) } : {}),
      participantCount: a.participants.length,
      xp: {
        granted: count('granted'),
        failed: count('failed'),
        pending: count('pending'),
      },
      xpGrantedTotal: a.participants.reduce(
        (sum, p) => sum + (p.xpStatus === 'granted' ? (p.xpAwarded ?? 0) : 0),
        0
      ),
      portraits,
    };
  });

  return {
    items,
    total,
    page: Math.floor(query.skip / query.limit) + 1,
    limit: query.limit,
    counts: { active, finished, xpPending, xpFailed },
  };
}

// ── Detail ───────────────────────────────────────────────

interface ISheetWithStatus extends ISheetDoc {
  status?: string | null;
}

async function toAdminView(adv: IAdventure): Promise<IAdventureAdminView> {
  const sheets = adv.participants.length
    ? new Map(
        (
          await PlayerModel.find({
            _id: { $in: adv.participants.map((p) => p.playerId) },
          })
            .select(`${SHEET_SELECT} status`)
            .lean<ISheetWithStatus[]>()
        ).map((d) => [String(d._id), d])
      )
    : new Map<string, ISheetWithStatus>();

  const userIds = [
    ...new Set([
      adv.narratorForumUserId,
      ...(adv.finishedByForumUserId !== undefined
        ? [adv.finishedByForumUserId]
        : []),
      ...adv.participants.map((p) => p.addedByForumUserId),
    ]),
  ];
  const users = await User.find({ forumUserId: { $in: userIds } })
    .select('username role forumUserId')
    .lean<{ username: string; role: string; forumUserId: number }[]>();
  const byId = new Map(users.map((u) => [u.forumUserId, u]));

  const participants = adv.participants.map((p): IAdventureAdminParticipant => {
    const sheet = sheets.get(String(p.playerId));
    const approved = !!sheet && (!sheet.status || sheet.status === 'approved');
    const addedByName = byId.get(p.addedByForumUserId)?.username;
    return {
      playerId: String(p.playerId),
      sheet: sheet ? toPublic(sheet) : null,
      sheetState: !sheet ? 'missing' : approved ? 'ok' : 'unapproved',
      addedAt: iso(p.addedAt),
      addedBy: {
        forumUserId: p.addedByForumUserId,
        ...(addedByName ? { username: addedByName } : {}),
      },
      ...(p.xpAwarded !== undefined ? { xpAwarded: p.xpAwarded } : {}),
      ...(p.xpStatus ? { xpStatus: p.xpStatus } : {}),
      ...(p.xpError ? { xpError: p.xpError } : {}),
      ...(p.xpPendingSince ? { xpPendingSince: iso(p.xpPendingSince) } : {}),
      ...(p.lootStatus ? { lootStatus: p.lootStatus } : {}),
      ...(p.lootError ? { lootError: p.lootError } : {}),
      ...(p.gilAwarded !== undefined ? { gilAwarded: p.gilAwarded } : {}),
      ...(p.itemsAwarded?.length
        ? {
            itemsAwarded: p.itemsAwarded.map((i) => ({
              itemId: String(i.itemId),
              name: i.name,
              qty: i.qty,
            })),
          }
        : {}),
    };
  });

  const narratorUser = byId.get(adv.narratorForumUserId);
  const finishedByName =
    adv.finishedByForumUserId !== undefined
      ? byId.get(adv.finishedByForumUserId)?.username
      : undefined;
  const hasPendingXp = adv.participants.some(
    (p) => p.xpStatus === 'pending' || p.lootStatus === 'pending'
  );
  const hasFailedXp = adv.participants.some(
    (p) => p.xpStatus === 'failed' || p.lootStatus === 'failed'
  );
  // Reopening also waits for items/gil that are in flight or failed.
  const payoutBlocks = adv.participants.some(
    (p) =>
      p.xpStatus === 'pending' ||
      p.xpStatus === 'failed' ||
      p.lootStatus === 'pending' ||
      p.lootStatus === 'failed'
  );
  const logs = await resolveLogs(adv.forumTopicId, sheets);
  return {
    forumTopicId: adv.forumTopicId,
    ...(adv.topicTitle ? { topicTitle: adv.topicTitle } : {}),
    topicUrl: topicUrl(adv.forumTopicId),
    status: adv.status,
    createdAt: iso(adv.createdAt),
    updatedAt: iso(adv.updatedAt),
    ...(adv.finishedAt ? { finishedAt: iso(adv.finishedAt) } : {}),
    narrator: {
      forumUserId: adv.narratorForumUserId,
      username: adv.narratorUsername,
      linked: !!narratorUser,
      ...(narratorUser ? { role: narratorUser.role } : {}),
    },
    ...(adv.finishedByForumUserId !== undefined
      ? {
          finishedBy: {
            forumUserId: adv.finishedByForumUserId,
            ...(finishedByName ? { username: finishedByName } : {}),
          },
        }
      : {}),
    participants,
    watchers: await toWatcherViews(adv.watchers),
    deleteBlocker: deleteBlocker(adv),
    canReopen: adv.status === 'finished' && !payoutBlocks,
    hasPendingXp,
    hasFailedXp,
    ledger: toLedgerView(adv.ledger, sheets),
    rounds: toRoundsView(adv.rounds),
    logs,
  };
}

async function resolveLogs(
  forumTopicId: number,
  known: Map<string, ISheetWithStatus>
): Promise<IAdventureAdminLog[]> {
  const entries = await listAdventureLogs(forumTopicId, ADVENTURE_LOG_LIMIT);
  const missing = [
    ...new Set(
      entries.flatMap((e) =>
        e.playerId && !known.has(e.playerId) ? [e.playerId] : []
      )
    ),
  ];
  const extra = missing.length
    ? new Map(
        (
          await PlayerModel.find({ _id: { $in: missing } })
            .select('name')
            .lean<{ _id: Types.ObjectId; name?: string }[]>()
        ).map((d) => [String(d._id), d.name])
      )
    : new Map<string, string | undefined>();
  return entries.map((e) => {
    const name = e.playerId
      ? (known.get(e.playerId)?.name ?? extra.get(e.playerId))
      : undefined;
    return { ...e, ...(name ? { playerName: name } : {}) };
  });
}

export async function getAdventureAdmin(
  topicId: number,
  actor: IAdventureReader | null
): Promise<IAdventureAdminView> {
  requireReader(actor);
  await connectDB();
  return toAdminView(await requireAdventure(topicId));
}

// ── Narrators and topic preview ──────────────────────────

export async function listNarratorOptions(
  actor: IAdventureReader | null
): Promise<INarratorOption[]> {
  requireReader(actor);
  await connectDB();
  const roles = ROLES.filter((r) => canNarrate(r));
  const users = await User.find({ role: { $in: roles } })
    .select('username role forumUserId avatarUrl')
    .sort({ username: 1 })
    .collation({ locale: 'pt', strength: 2 })
    .lean<
      {
        username: string;
        role: string;
        forumUserId?: number;
        avatarUrl?: string;
      }[]
    >();
  return users
    .filter((u) => canNarrate(u.role))
    .map((u) => ({
      forumUserId: typeof u.forumUserId === 'number' ? u.forumUserId : null,
      username: u.username,
      role: u.role,
      ...(u.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
      linked: typeof u.forumUserId === 'number',
    }));
}

function parseRefOrThrow(ref: unknown): number {
  const id = parseTopicRef(ref, FORUM_BASE);
  if (id === null) throw new AdventureError('Tópico inválido.', 400);
  return id;
}

export async function previewTopicTitle(
  ref: unknown,
  actor: IAdventureReader | null
): Promise<ITopicPreview> {
  requireReader(actor);
  const forumTopicId = parseRefOrThrow(ref);
  await connectDB();
  const existing = await findDoc(forumTopicId);
  const existingAdventure = existing
    ? {
        forumTopicId,
        ...(existing.topicTitle ? { topicTitle: existing.topicTitle } : {}),
        narratorUsername: existing.narratorUsername,
      }
    : undefined;
  try {
    const title = await readTopicTitle(forumTopicId);
    return {
      forumTopicId,
      title: title ?? null,
      exists: true,
      ...(existingAdventure ? { existingAdventure } : {}),
    };
  } catch (error) {
    if (error instanceof AdventureError && error.status === 404) {
      return {
        forumTopicId,
        title: null,
        exists: false,
        ...(existingAdventure ? { existingAdventure } : {}),
      };
    }
    throw error;
  }
}

async function requireNarrator(forumUserId: unknown) {
  if (typeof forumUserId !== 'number' || !Number.isSafeInteger(forumUserId)) {
    throw new AdventureError('Narrador não encontrado.', 404);
  }
  const user = await User.findOne({ forumUserId })
    .select('username role forumUserId')
    .lean<{ username: string; role: string; forumUserId: number }>();
  if (!user) throw new AdventureError('Narrador não encontrado.', 404);
  if (!canNarrate(user.role)) {
    throw new AdventureError('Esse usuário não é narrador.', 400);
  }
  return user;
}

function log(
  action: AdventureLogAction,
  adv: Pick<IAdventure, '_id' | 'forumTopicId'>,
  actor: IAdventureActor,
  extra: {
    changes?: IAdventureLogChange[];
    playerId?: string;
    snapshot?: unknown;
    via?: AdventureLogVia;
  } = {}
) {
  const { via = 'app', ...rest } = extra;
  return recordAdventureLog({
    adventureId: adv._id as Types.ObjectId,
    forumTopicId: adv.forumTopicId,
    action,
    via,
    byUsername: actor.username,
    byForumUserId: actor.forumUserId,
    ...rest,
  });
}

// ── Create ───────────────────────────────────────────────

export async function createAdventureAdmin(
  input: ICreateAdventureAdminInput,
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  const topicId = parseRefOrThrow(input.topic);
  const narrator = await requireNarrator(input.narratorForumUserId);
  await ensureIndexes();

  const conflict = (existing: IAdventure) =>
    new AdventureError('Já existe uma aventura neste tópico.', 409, {
      existing: {
        forumTopicId: existing.forumTopicId,
        ...(existing.topicTitle ? { topicTitle: existing.topicTitle } : {}),
        narratorUsername: existing.narratorUsername,
      },
    });
  const existing = await findDoc(topicId);
  if (existing) throw conflict(existing);

  // Always asks the forum: a 404 refuses; any other failure goes on untitled.
  const forumTitle = await readTopicTitle(topicId);
  const topicTitle = sanitizeAdventureTitle(input.title) ?? forumTitle;
  try {
    const doc = await Adventure.create({
      forumTopicId: topicId,
      ...(topicTitle ? { topicTitle } : {}),
      narratorForumUserId: narrator.forumUserId,
      narratorUsername: narrator.username,
      status: 'active',
      participants: [],
      startNotice: true,
    });
    await log('create', doc, actor, {
      changes: [
        { field: 'topicTitle', after: topicTitle ?? null },
        { field: 'narrator', after: narrator.username },
      ],
    });
    return toAdminView(doc.toObject() as IAdventure);
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const again = await findDoc(topicId);
    if (again) throw conflict(again);
    throw error;
  }
}

// ── Update ───────────────────────────────────────────────

export async function updateAdventureAdmin(
  topicId: number,
  input: IUpdateAdventureAdminInput,
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  if (input.title !== undefined && input.refreshTitle) {
    throw new AdventureError(
      'Informe o título ou peça para relê-lo, não os dois.'
    );
  }
  const adv = await requireAdventure(topicId);
  if (
    input.expectedUpdatedAt !== undefined &&
    input.expectedUpdatedAt !== iso(adv.updatedAt)
  ) {
    throw new AdventureError('A aventura mudou. Recarregue.', 409);
  }

  const set: Record<string, unknown> = {};
  const unset: Record<string, ''> = {};
  const changes: IAdventureLogChange[] = [];

  let newTitle: string | null | undefined;
  if (input.refreshTitle) {
    const read = await readTopicTitle(topicId);
    if (read) {
      newTitle = read;
    } else if (isNonTopicTitle(adv.topicTitle)) {
      // The stored title is the login-page garbage from an earlier read: a
      // failed read clears it rather than keeping it.
      newTitle = null;
    } else {
      throw new AdventureError('Não foi possível ler o título no fórum.', 502);
    }
  } else if (input.title !== undefined) {
    newTitle = sanitizeAdventureTitle(input.title);
    // A title that cleans to the current one is ignored when the narrator
    // changes too (the diff below skips it); alone, it says why nothing happens.
    if ((newTitle ?? undefined) === adv.topicTitle) {
      if (input.narratorForumUserId === undefined) {
        throw new AdventureError(
          'O título já é esse (espaços extras e marcas do fórum são ignorados).',
          400
        );
      }
    }
  }
  if (newTitle !== undefined && (newTitle ?? undefined) !== adv.topicTitle) {
    if (newTitle) set.topicTitle = newTitle;
    else unset.topicTitle = '';
    changes.push({
      field: 'topicTitle',
      before: adv.topicTitle ?? null,
      after: newTitle,
    });
  }

  if (
    input.narratorForumUserId !== undefined &&
    input.narratorForumUserId !== adv.narratorForumUserId
  ) {
    const narrator = await requireNarrator(input.narratorForumUserId);
    const watching = adv.watchers?.find(
      (w) => w.forumUserId === narrator.forumUserId
    );
    if (watching) {
      throw new AdventureError(
        `${watching.username} está como jogador sem ficha; remova antes.`,
        409
      );
    }
    if (adv.participants.length) {
      const clash = await PlayerModel.findOne({
        _id: { $in: adv.participants.map((p) => p.playerId) },
        ownerForumUserId: narrator.forumUserId,
      })
        .select('name')
        .lean<{ name?: string }>();
      if (clash) {
        throw new AdventureError(
          `${clash.name || 'Uma ficha'} é ficha do novo narrador; remova-a antes.`,
          409
        );
      }
    }
    set.narratorForumUserId = narrator.forumUserId;
    set.narratorUsername = narrator.username;
    // The cached round belongs to the old narrator.
    unset.postWatch = '';
    changes.push({
      field: 'narrator',
      before: adv.narratorUsername,
      after: narrator.username,
    });
  }

  if (!changes.length) throw new AdventureError('Nada para alterar.', 400);

  const res = await Adventure.updateOne(
    { _id: adv._id, updatedAt: adv.updatedAt },
    {
      ...(Object.keys(set).length ? { $set: set } : {}),
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    }
  );
  if (res.matchedCount === 0) {
    throw new AdventureError('A aventura mudou. Recarregue.', 409);
  }
  await log('update', adv, actor, { changes });
  return toAdminView(await requireAdventure(topicId));
}

// ── Delete ───────────────────────────────────────────────

export async function deleteAdventureAdmin(
  topicId: number,
  confirm: unknown,
  actor: IAdventureActor | null
): Promise<{ deleted: true; forumTopicId: number }> {
  requireWriter(actor);
  await connectDB();
  const adv = await requireAdventure(topicId);
  // The typed number is skipped only when nothing is at stake: the server
  // decides this from the stored document, never from the client.
  const nothingToLose =
    adv.status === 'active' && adv.participants.length === 0;
  if (!nothingToLose && parseTopicId(confirm) !== topicId) {
    throw new AdventureError('Confirme digitando o número do tópico.', 400);
  }
  const blocker = deleteBlocker(adv);
  if (blocker) throw new AdventureError(blocker, 409);

  // Atomic: a grant that started after the read keeps the delete from matching.
  // Only the adventure document goes; events keep an orphan adventureId.
  const deleted = await Adventure.findOneAndDelete({
    _id: adv._id,
    'participants.xpStatus': { $ne: 'pending' },
    'participants.lootStatus': { $ne: 'pending' },
    // Without a typed confirmation the match must still be empty and active.
    ...(nothingToLose ? { status: 'active', participants: { $size: 0 } } : {}),
  }).lean<IAdventure>();
  if (!deleted) {
    const now = await findDoc(topicId);
    if (!now || String(now._id) !== String(adv._id)) {
      throw new AdventureError('Aventura não encontrada.', 404);
    }
    // Tell a changed adventure (someone joined, or it was reopened) apart
    // from a grant that started after the read.
    const changed =
      now.status !== adv.status ||
      now.participants.length !== adv.participants.length;
    throw new AdventureError(
      changed
        ? 'A aventura mudou. Recarregue a página e tente de novo.'
        : 'A concessão de XP começou agora; tente de novo.',
      409
    );
  }
  await log('delete', adv, actor, {
    snapshot: JSON.parse(JSON.stringify(deleted)),
  });
  return { deleted: true, forumTopicId: topicId };
}

// ── Wrappers over the existing narrator flows ────────────

/** Sheets returned per search: the picker asks again as the admin types. */
export const CANDIDATES_LIMIT = 50;

export async function listCandidatesAdmin(
  topicId: number,
  actor: IAdventureActor | null,
  q?: string
): Promise<ICandidate[]> {
  requireWriter(actor);
  await connectDB();
  return listCandidates(topicId, actor, { q, limit: CANDIDATES_LIMIT });
}

export async function addParticipantAdmin(
  topicId: number,
  playerId: string,
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  await addParticipant(topicId, playerId, actor);
  const adv = await requireAdventure(topicId);
  await log('addParticipant', adv, actor, { playerId });
  return toAdminView(adv);
}

export async function removeParticipantAdmin(
  topicId: number,
  playerId: string,
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  await removeParticipant(topicId, playerId, actor);
  const adv = await requireAdventure(topicId);
  await log('removeParticipant', adv, actor, { playerId });
  return toAdminView(adv);
}

export async function searchPlayersAdmin(
  topicId: number,
  actor: IAdventureActor | null,
  query: string
): Promise<IPlayerSearchResult[]> {
  requireWriter(actor);
  await connectDB();
  return searchPlayers(topicId, actor, query);
}

async function changeWatcher(
  action: () => Promise<unknown>,
  logged: 'addWatcher' | 'removeWatcher',
  topicId: number,
  forumUserIds: number[],
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  const before = (await findDoc(topicId))?.watchers;
  await action();
  const adv = await requireAdventure(topicId);
  const known = [...(adv.watchers ?? []), ...(before ?? [])];
  await log(logged, adv, actor, {
    changes: forumUserIds.map((id) => ({
      field: 'watcher',
      after: known.find((w) => w.forumUserId === id)?.username ?? `#${id}`,
    })),
  });
  return toAdminView(adv);
}

export const addWatchersAdmin = (
  topicId: number,
  forumUserIds: number[],
  actor: IAdventureActor | null
) =>
  changeWatcher(
    () => addWatchers(topicId, forumUserIds, actor),
    'addWatcher',
    topicId,
    forumUserIds,
    actor
  );

export const removeWatcherAdmin = (
  topicId: number,
  forumUserId: number,
  actor: IAdventureActor | null
) =>
  changeWatcher(
    () => removeWatcher(topicId, forumUserId, actor),
    'removeWatcher',
    topicId,
    [forumUserId],
    actor
  );

export async function reopenAdventureAdmin(
  topicId: number,
  actor: IAdventureActor | null
): Promise<IAdventureAdminView> {
  requireWriter(actor);
  await connectDB();
  await reopenAdventure(topicId, actor);
  const adv = await requireAdventure(topicId);
  await log('reopen', adv, actor);
  return toAdminView(adv);
}

export async function retryXpAdmin(
  topicId: number,
  actor: IAdventureActor | null
): Promise<IRetryXpAdminResult> {
  requireWriter(actor);
  await connectDB();
  const summary = await retryFailedPayouts(topicId, actor);
  const adv = await requireAdventure(topicId);
  // Parallel resends: only the one that paid has lines; the rest log nothing.
  if (summary.lines.length > 0) {
    await log('retryXp', adv, actor, {
      changes: summary.lines.map((l) => ({
        field: `xp:${l.playerId}`,
        after: {
          status: lineStatus(l),
          xp: l.xp,
          ...(l.gil ? { gil: l.gil } : {}),
          ...(l.items
            ? { items: l.items.map((i) => ({ name: i.name, qty: i.qty })) }
            : {}),
        },
      })),
    });
  }
  return {
    summary: { lines: summary.lines, failed: summary.failed },
    view: await toAdminView(adv),
  };
}

/**
 * Resend of the undelivered XP from the [aventura] embed. Same payment code
 * as the admin's (`retryFailedPayouts`, which also checks that the caller is the
 * adventure's narrator or an admin, and keeps it idempotent); this only adds
 * the audit entry, marked as coming through the embed.
 */
export async function retryXpEmbed(
  topicId: number,
  actor: IAdventureActor | null
): Promise<IFinishSummary> {
  await connectDB();
  const summary = await retryFailedPayouts(topicId, actor);
  const adv = await requireAdventure(topicId);
  if (summary.lines.length > 0) {
    await log('retryXp', adv, actor as IAdventureActor, {
      via: 'embed',
      changes: summary.lines.map((l) => ({
        field: `xp:${l.playerId}`,
        after: {
          status: lineStatus(l),
          xp: l.xp,
          ...(l.gil ? { gil: l.gil } : {}),
          ...(l.items
            ? { items: l.items.map((i) => ({ name: i.name, qty: i.qty })) }
            : {}),
        },
      })),
    });
  }
  return summary;
}
