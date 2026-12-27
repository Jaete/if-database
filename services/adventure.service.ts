import { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import ItemModel from '../db/items/items';
import UserModel from '../db/users/users';
import type {
  AdventureLedgerStatus,
  AdventureLootStatus,
  AdventureStatus,
  AdventureXpStatus,
  IAdventure,
  IAdventureItemLine,
  IAdventureLedgerEntry,
  IAdventureParticipant,
  IAdventureRound,
  IAdventureWatcher,
  IRoundParticipant,
} from '../db/adventures/adventure';
import {
  adventureLabel,
  canCreateAdventure,
  canEditAdventure,
  canReopenAdventure,
  escapeRegex,
  extractTopicTitle,
  isStalePending,
  isStalePendingLoot,
  parseTopicId,
  STALE_PENDING_MS,
  validXp,
} from '../lib/adventure';
import {
  GIL_GRANT_MAX,
  REASON_MAX,
  ledgerSeal,
  parseBonus,
  parseGilOverrides,
  parseXpSources,
  participantTotals,
  roundSources,
} from '../lib/adventureLedger';
import type { IXpSource } from '../lib/adventureLedger';
import {
  buildReport,
  deliveryOf,
  type Delivery,
  type IPublicReport,
  type IRoundLike,
} from '../lib/adventureReport';
import { rowsOfEntry, summarizeEntry } from '../lib/adventureLedgerSummary';
import type { ISummaryRow } from '../lib/adventureLedgerSummary';
import { parseRole } from '../lib/roles';
import { recordAdventureLog } from './adventureLog.service';
import {
  LootError,
  grantAdventureLoot,
  lootEventExists,
} from './adventureLoot.service';
import { getEmbedSession } from './embedAuth.service';
import { ForumRedirectError, fetchTopicHtml } from './forumSheet.service';
import {
  LevelUpError,
  XP_GRANT_MAX,
  grantAdventureXp,
} from './levelUp.service';

export const FORUM_BASE =
  process.env.FORUM_ORIGIN || 'https://isekaifantasy.forumbrasil.net';

export class AdventureError extends Error {
  status: number;
  /** Extra, non-sensitive details for the caller (e.g. the clashing adventure). */
  data?: Record<string, unknown>;
  constructor(message: string, status = 400, data?: Record<string, unknown>) {
    super(message);
    this.name = 'AdventureError';
    this.status = status;
    if (data) this.data = data;
  }
}

/** Who is calling, with role and id RE-READ from the database. */
export interface IAdventureActor {
  username: string;
  forumUserId: number;
  role: string;
}

export { parseTopicId };

const OBJECT_ID = /^[0-9a-f]{24}$/i;
// Sheets without `status` are old, already accepted ones.
export const APPROVED = { status: { $in: ['approved' as const, null] } };

/** The caller (session re-read from the database), or null without session. */
export async function resolveAdventureActor(): Promise<IAdventureActor | null> {
  const session = await getEmbedSession();
  if (!session) return null;
  return {
    username: session.username,
    forumUserId: session.forumUserId,
    role: parseRole(session.role) ?? 'viewer',
  };
}

let indexesReady: Promise<unknown> | null = null;
/** The unique partial index is a business rule: never write before it exists. */
export function ensureIndexes() {
  if (!indexesReady) {
    indexesReady = Adventure.init().catch((error) => {
      indexesReady = null;
      throw error;
    });
  }
  return indexesReady;
}

export const isDuplicateKey = (e: unknown) =>
  !!e && typeof e === 'object' && (e as { code?: number }).code === 11000;

// ── Public projection ────────────────────────────────────

export interface IPublicSheet {
  _id: string;
  name: string;
  class: string;
  level: number;
  image?: string;
  icon?: string;
  ownerUsername?: string;
}

export interface ISheetDoc {
  _id: Types.ObjectId;
  name?: string;
  class?: string;
  level?: number;
  image?: string;
  icon?: string;
  ownerUsername?: string;
  ownerForumUserId?: number;
}

export const SHEET_SELECT =
  'name class level image icon ownerUsername ownerForumUserId';

export const toPublic = (p: ISheetDoc): IPublicSheet => ({
  _id: String(p._id),
  name: p.name ?? '',
  class: p.class ?? '',
  level: Math.max(1, Math.floor(Number(p.level) || 1)),
  ...(p.image ? { image: p.image } : {}),
  ...(p.icon ? { icon: p.icon } : {}),
  ...(p.ownerUsername ? { ownerUsername: p.ownerUsername } : {}),
});

/** Approved sheets by id; deleted or no longer approved ones are absent. */
export async function loadSheets(ids: Types.ObjectId[]) {
  if (!ids.length) return new Map<string, ISheetDoc>();
  const docs = await PlayerModel.find({ _id: { $in: ids }, ...APPROVED })
    .select(SHEET_SELECT)
    .lean<ISheetDoc[]>();
  return new Map(docs.map((d) => [String(d._id), d]));
}

export interface IAdventureParticipantView {
  player: IPublicSheet;
  addedAt: string;
  xpAwarded?: number;
  xpStatus?: AdventureXpStatus;
  /** When the grant started, while it is 'pending' (ISO). */
  xpPendingSince?: string;
  /** Only for editors of the adventure. */
  xpError?: string;
  /** Loot delivery of the finish; only for editors of the adventure. */
  lootStatus?: AdventureLootStatus;
  /** When the loot delivery started, while it is 'pending' (ISO). */
  lootPendingSince?: string;
  lootError?: string;
  gilAwarded?: number;
  itemsAwarded?: { itemId: string; name: string; qty: number }[];
}

export interface ILedgerRecipientView {
  playerId: string;
  /** Read live from the sheet ('' when the sheet is gone). */
  name: string;
  xp?: number;
  gil?: number;
  items?: { itemId: string; name: string; qty: number }[];
}

/** Public projection of a ledger entry: no errors, no forum ids of editors. */
export interface ILedgerEntryView {
  id: string;
  kind: 'xp' | 'item';
  recipients: ILedgerRecipientView[];
  reason?: string;
  forumPostId?: number;
  status: AdventureLedgerStatus;
  settledRound?: number;
  rev: number;
  createdAt: string;
  createdByUsername: string;
}

const itemLines = (items: IAdventureItemLine[]) =>
  items.map((i) => ({ itemId: String(i.itemId), name: i.name, qty: i.qty }));

export function toLedgerView(
  ledger: IAdventureLedgerEntry[] | undefined,
  sheets: Map<string, ISheetDoc>
): ILedgerEntryView[] {
  return (ledger ?? []).map((e) => ({
    id: String(e._id),
    kind: e.kind,
    recipients: e.recipients.map((r) => ({
      playerId: String(r.playerId),
      name: sheets.get(String(r.playerId))?.name ?? '',
      ...(r.xp !== undefined ? { xp: r.xp } : {}),
      ...(r.gil !== undefined ? { gil: r.gil } : {}),
      ...(r.items?.length ? { items: itemLines(r.items) } : {}),
    })),
    ...(e.reason ? { reason: e.reason } : {}),
    ...(e.forumPostId !== undefined ? { forumPostId: e.forumPostId } : {}),
    status: e.status,
    ...(e.settledRound !== undefined ? { settledRound: e.settledRound } : {}),
    rev: e.rev,
    createdAt: new Date(e.createdAt).toISOString(),
    createdByUsername: e.createdByUsername,
  }));
}

/** A stored round for the editors: origins and errors included. */
export interface IAdventureRoundView {
  round: number;
  finishedAt: string;
  finishedByForumUserId: number;
  finishPostId?: number;
  receiptLabel?: string;
  sources: {
    line: string;
    unit: 'xp' | 'gil' | 'item';
    value: number;
    scope: 'group' | 'individual';
    kind: 'source' | 'bonus' | 'entry';
    recipients: 'all' | string[];
    entryId?: string;
    forumPostId?: number;
    entryKind?: 'xp' | 'item';
  }[];
  participants: {
    playerId: string;
    name: string;
    className?: string;
    level: number;
    levelUnlocked?: number;
    ownerUsername?: string;
    image?: string;
    xp: number;
    xpLines: {
      line: string;
      value: number;
      scope: 'group' | 'individual';
      kind: 'source' | 'bonus' | 'entry';
      entryId?: string;
      forumPostId?: number;
    }[];
    gil: number;
    gilLines: {
      value: number;
      source: 'mission' | 'entry';
      scope: 'group' | 'individual';
      entryId?: string;
      forumPostId?: number;
      reason?: string;
    }[];
    items: {
      itemId: string;
      name: string;
      qty: number;
      icon?: string;
      entryId?: string;
      forumPostId?: number;
    }[];
    xpStatus: AdventureXpStatus;
    xpError?: string;
    lootStatus?: AdventureLootStatus;
    lootError?: string;
  }[];
}

export function toRoundsView(
  rounds: IAdventureRound[] | undefined
): IAdventureRoundView[] {
  return (rounds ?? []).map((r) => ({
    round: r.round,
    finishedAt: new Date(r.finishedAt).toISOString(),
    finishedByForumUserId: r.finishedByForumUserId,
    ...(r.finishPostId !== undefined ? { finishPostId: r.finishPostId } : {}),
    ...(r.receiptLabel ? { receiptLabel: r.receiptLabel } : {}),
    sources: (r.sources ?? []).map((x) => ({
      line: x.line,
      unit: x.unit,
      value: x.value,
      scope: x.scope,
      kind: x.kind,
      recipients: x.recipients === 'all' ? 'all' : x.recipients.map(String),
      ...(x.entryId ? { entryId: String(x.entryId) } : {}),
      ...(x.forumPostId !== undefined ? { forumPostId: x.forumPostId } : {}),
      ...(x.entryKind ? { entryKind: x.entryKind } : {}),
    })),
    participants: (r.participants ?? []).map((p) => ({
      playerId: String(p.playerId),
      name: p.name,
      ...(p.className ? { className: p.className } : {}),
      level: p.level,
      ...(p.levelUnlocked !== undefined
        ? { levelUnlocked: p.levelUnlocked }
        : {}),
      ...(p.ownerUsername ? { ownerUsername: p.ownerUsername } : {}),
      ...(p.image ? { image: p.image } : {}),
      xp: p.xp,
      xpLines: (p.xpLines ?? []).map((l) => ({
        line: l.line,
        value: l.value,
        scope: l.scope,
        kind: l.kind,
        ...(l.entryId ? { entryId: String(l.entryId) } : {}),
        ...(l.forumPostId !== undefined ? { forumPostId: l.forumPostId } : {}),
      })),
      gil: p.gil,
      gilLines: (p.gilLines ?? []).map((l) => ({
        value: l.value,
        source: l.source,
        scope: l.scope,
        ...(l.entryId ? { entryId: String(l.entryId) } : {}),
        ...(l.forumPostId !== undefined ? { forumPostId: l.forumPostId } : {}),
        ...(l.reason ? { reason: l.reason } : {}),
      })),
      items: (p.items ?? []).map((i) => ({
        itemId: String(i.itemId),
        name: i.name,
        qty: i.qty,
        ...(i.icon ? { icon: i.icon } : {}),
        ...(i.entryId ? { entryId: String(i.entryId) } : {}),
        ...(i.forumPostId !== undefined ? { forumPostId: i.forumPostId } : {}),
      })),
      xpStatus: p.xpStatus,
      ...(p.xpError ? { xpError: p.xpError } : {}),
      ...(p.lootStatus ? { lootStatus: p.lootStatus } : {}),
      ...(p.lootError ? { lootError: p.lootError } : {}),
    })),
  }));
}

export interface IAdventureWatcherView {
  forumUserId: number;
  username: string;
  avatarUrl?: string;
  addedAt: string;
}

/** Watchers with the current avatar of each account. */
export async function toWatcherViews(
  watchers: IAdventureWatcher[] | undefined
): Promise<IAdventureWatcherView[]> {
  if (!watchers?.length) return [];
  const users = await UserModel.find({
    forumUserId: { $in: watchers.map((w) => w.forumUserId) },
  })
    .select('forumUserId avatarUrl')
    .lean<{ forumUserId: number; avatarUrl?: string }[]>();
  const avatars = new Map(users.map((u) => [u.forumUserId, u.avatarUrl]));
  return watchers.map((w) => {
    const avatarUrl = avatars.get(w.forumUserId);
    return {
      forumUserId: w.forumUserId,
      username: w.username,
      ...(avatarUrl ? { avatarUrl } : {}),
      addedAt: new Date(w.addedAt).toISOString(),
    };
  });
}

export interface IAdventureView {
  forumTopicId: number;
  topicTitle?: string;
  narrator: { forumUserId: number; username: string };
  status: AdventureStatus;
  createdAt: string;
  finishedAt?: string;
  participants: IAdventureParticipantView[];
  /** Players without a sheet: post alerts only, never rewarded. */
  watchers: IAdventureWatcherView[];
  /** Public, even before the finish. */
  ledger: ILedgerEntryView[];
  /** Round number of the last finish (0 before any). */
  round: number;
  /** Every finish with origins and errors; editors only. */
  rounds?: IAdventureRoundView[];
}

export async function toView(
  adv: IAdventure,
  includeErrors: boolean
): Promise<IAdventureView> {
  const sheets = await loadSheets([
    ...adv.participants.map((p) => p.playerId),
    ...(adv.ledger ?? []).flatMap((e) => e.recipients.map((r) => r.playerId)),
  ]);
  const participants: IAdventureParticipantView[] = [];
  for (const part of adv.participants) {
    const sheet = sheets.get(String(part.playerId));
    if (!sheet) continue;
    participants.push({
      player: toPublic(sheet),
      addedAt: new Date(part.addedAt).toISOString(),
      ...(part.xpAwarded !== undefined ? { xpAwarded: part.xpAwarded } : {}),
      ...(part.xpStatus ? { xpStatus: part.xpStatus } : {}),
      ...(part.xpStatus === 'pending' && part.xpPendingSince
        ? { xpPendingSince: new Date(part.xpPendingSince).toISOString() }
        : {}),
      ...(includeErrors && part.xpError ? { xpError: part.xpError } : {}),
      // The state alone is public (the report already says it); the amounts
      // and errors are for editors.
      ...(part.lootStatus ? { lootStatus: part.lootStatus } : {}),
      ...(part.lootStatus === 'pending' && part.lootPendingSince
        ? { lootPendingSince: new Date(part.lootPendingSince).toISOString() }
        : {}),
      ...(includeErrors && part.lootError ? { lootError: part.lootError } : {}),
      ...(includeErrors && part.gilAwarded !== undefined
        ? { gilAwarded: part.gilAwarded }
        : {}),
      ...(includeErrors && part.itemsAwarded?.length
        ? { itemsAwarded: itemLines(part.itemsAwarded) }
        : {}),
    });
  }
  return {
    forumTopicId: adv.forumTopicId,
    ...(adv.topicTitle ? { topicTitle: adv.topicTitle } : {}),
    narrator: {
      forumUserId: adv.narratorForumUserId,
      username: adv.narratorUsername,
    },
    status: adv.status,
    createdAt: new Date(adv.createdAt).toISOString(),
    ...(adv.finishedAt
      ? { finishedAt: new Date(adv.finishedAt).toISOString() }
      : {}),
    participants,
    watchers: await toWatcherViews(adv.watchers),
    ledger: toLedgerView(adv.ledger, sheets),
    round: adv.round ?? 0,
    ...(includeErrors ? { rounds: toRoundsView(adv.rounds) } : {}),
  };
}

export async function findDoc(topicId: number) {
  return Adventure.findOne({ forumTopicId: topicId }).lean<IAdventure>();
}

/** The adventure of a topic (public projection), or null. */
export async function getAdventureView(
  topicId: number,
  options: { includeErrors?: boolean } = {}
): Promise<IAdventureView | null> {
  const adv = await findDoc(topicId);
  return adv ? toView(adv, !!options.includeErrors) : null;
}

export interface IPublicStatus {
  exists: true;
  status: AdventureStatus;
  finishedAt?: string;
  topicTitle?: string;
  narratorUsername: string;
  narratorForumUserId: number;
  entries: {
    postId: number | null;
    kind: 'xp' | 'item';
    settled: boolean;
    summary: string;
    /** The same content as `summary`, structured (names and amounts only). */
    rows: ISummaryRow[];
    reason: string | null;
  }[];
  /** Round of the last finish (0 before any). */
  round: number;
  /** Round the `report` describes; null when nothing was ever delivered. */
  reportRound: number | null;
  delivery: Delivery;
  /** Oldest payout still 'pending' (ISO). */
  pendingSince?: string;
  report: IPublicReport | null;
}

/**
 * The public, cookie-less status of an adventure. Never carries an error
 * message, an owner's forum id or an internal id.
 */
export function toPublicStatus(
  adv: IAdventure,
  entries: ILedgerEntryView[]
): IPublicStatus {
  const rounds = adv.rounds ?? [];
  const last = rounds.length
    ? rounds.reduce((a, b) => (b.round > a.round ? b : a))
    : null;
  const pendingAt = adv.participants.flatMap((p) => [
    ...(p.xpStatus === 'pending' && p.xpPendingSince
      ? [new Date(p.xpPendingSince).getTime()]
      : []),
    ...(p.lootStatus === 'pending' && p.lootPendingSince
      ? [new Date(p.lootPendingSince).getTime()]
      : []),
  ]);
  return {
    exists: true,
    status: adv.status,
    ...(adv.finishedAt
      ? { finishedAt: new Date(adv.finishedAt).toISOString() }
      : {}),
    ...(adv.topicTitle ? { topicTitle: adv.topicTitle } : {}),
    narratorUsername: adv.narratorUsername,
    narratorForumUserId: adv.narratorForumUserId,
    entries: entries.map((e) => ({
      postId: e.forumPostId ?? null,
      kind: e.kind,
      settled: e.status === 'settled',
      summary: summarizeEntry(e),
      rows: rowsOfEntry(e),
      reason: e.reason ?? null,
    })),
    round: adv.round ?? 0,
    reportRound: last ? last.round : null,
    delivery: deliveryOf(last as IRoundLike | null),
    ...(pendingAt.length
      ? { pendingSince: new Date(Math.min(...pendingAt)).toISOString() }
      : {}),
    report: last ? buildReport(last as IRoundLike) : null,
  };
}

/** One query for the adventure plus one for the names of the entries. */
export async function getAdventureStatus(
  topicId: number
): Promise<IPublicStatus | null> {
  const adv = await findDoc(topicId);
  if (!adv) return null;
  const sheets = await loadSheets(
    (adv.ledger ?? []).flatMap((e) => e.recipients.map((r) => r.playerId))
  );
  return toPublicStatus(adv, toLedgerView(adv.ledger, sheets));
}

export async function requireAdventure(topicId: number) {
  const adv = await findDoc(topicId);
  if (!adv) throw new AdventureError('Aventura não encontrada.', 404);
  return adv;
}

export function requireEditor(actor: IAdventureActor | null, adv: IAdventure) {
  if (!actor) throw new AdventureError('Entre com a sua conta do fórum.', 401);
  if (!canEditAdventure(actor, adv)) {
    throw new AdventureError(
      'Só o narrador desta aventura ou a staff pode alterá-la.',
      403
    );
  }
}

// ── Create ───────────────────────────────────────────────

// Títulos de páginas do próprio fórum que não são o nome do tópico (tela de
// login quando o tópico é fechado à staff, mensagens genéricas do phpBB).
const NON_TOPIC_TITLES = new Set([
  'iniciar sessão',
  'entrar',
  'login',
  'informação',
  'aviso',
  'mensagem',
  'erro',
]);

export function isNonTopicTitle(title: string | undefined): boolean {
  return !!title && NON_TOPIC_TITLES.has(title.trim().toLowerCase());
}

/**
 * Only a redirect that stays on this topic is followed: same origin as
 * FORUM_BASE and a path starting with `/t<topicId>` (the forum's 301 to the
 * slugged URL). Anything else (login, another site, another topic) → null.
 */
function ownTopicRedirect(location: string, topicId: number): string | null {
  if (!location) return null;
  let target: URL;
  try {
    target = new URL(location, `${FORUM_BASE}/t${topicId}-`);
  } catch {
    return null;
  }
  if (target.origin !== new URL(FORUM_BASE).origin) return null;
  if (!new RegExp(`^/t${topicId}(?!\\d)`).test(target.pathname)) return null;
  return target.toString();
}

export async function readTopicTitle(
  topicId: number,
  fetchImpl?: typeof fetch
): Promise<string | undefined> {
  const options = { fetchImpl, redirect: 'manual' as const };
  try {
    let html: string;
    try {
      html = await fetchTopicHtml(`${FORUM_BASE}/t${topicId}-`, options);
    } catch (error) {
      // At most one hop, and only onto this same topic. A second redirect
      // (or any redirect elsewhere) is a ForumRedirectError → undefined.
      // A 404 still throws AdventureError (createAdventure and the preview
      // rely on it to refuse a topic that does not exist).
      if (!(error instanceof ForumRedirectError)) throw error;
      const next = ownTopicRedirect(error.location, topicId);
      if (!next) return undefined;
      html = await fetchTopicHtml(next, options);
    }
    const title = extractTopicTitle(html) ?? undefined;
    return isNonTopicTitle(title) ? undefined : title;
  } catch (error) {
    // Only an explicit 404 refuses; any other failure creates without title.
    if (error instanceof Error && /respondeu 404\b/.test(error.message)) {
      throw new AdventureError('Esse tópico não existe no fórum.', 404);
    }
    return undefined;
  }
}

/** Idempotent: a second create for the same topic returns the existing one. */
export async function createAdventure(
  topicId: number,
  actor: IAdventureActor | null
): Promise<{ view: IAdventureView; created: boolean }> {
  if (!actor) throw new AdventureError('Entre com a sua conta do fórum.', 401);
  if (!canCreateAdventure(actor)) {
    throw new AdventureError('Só narradores podem iniciar uma aventura.', 403);
  }
  await ensureIndexes();
  const existing = await findDoc(topicId);
  if (existing) return { view: await toView(existing, true), created: false };

  const topicTitle = await readTopicTitle(topicId);
  try {
    const doc = await Adventure.create({
      forumTopicId: topicId,
      ...(topicTitle ? { topicTitle } : {}),
      narratorForumUserId: actor.forumUserId,
      narratorUsername: actor.username,
      status: 'active',
      participants: [],
      startNotice: true,
    });
    return {
      view: await toView(doc.toObject() as IAdventure, true),
      created: true,
    };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const again = await requireAdventure(topicId);
    return { view: await toView(again, true), created: false };
  }
}

// ── Candidates ───────────────────────────────────────────

export type CandidateState =
  | 'available'
  | 'inThis'
  | 'inOtherAdventure'
  | 'own';

export interface ICandidate {
  player: IPublicSheet;
  state: CandidateState;
  otherAdventure?: { forumTopicId: number; title?: string };
  /** Who owns the sheet when `state` is `own` (the narrator wins a tie). */
  ownedBy?: 'narrator' | 'actor';
}

export interface IListCandidatesOptions {
  /** Case-insensitive match on the sheet name or its owner's username. */
  q?: string;
  /** Caps the result, by sheet name. */
  limit?: number;
}

export async function listCandidates(
  topicId: number,
  actor: IAdventureActor | null,
  options: IListCandidatesOptions = {}
): Promise<ICandidate[]> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  const text = options.q?.trim().slice(0, 100);
  const regex = text ? new RegExp(escapeRegex(text), 'i') : null;
  const found = PlayerModel.find({
    ...APPROVED,
    ...(regex ? { $or: [{ name: regex }, { ownerUsername: regex }] } : {}),
  })
    .select(SHEET_SELECT)
    .sort({ name: 1 });
  const sheets = await (
    options.limit ? found.limit(options.limit) : found
  ).lean<ISheetDoc[]>();
  const inThis = new Set(adv.participants.map((p) => String(p.playerId)));
  const others = await Adventure.find({
    status: 'active',
    forumTopicId: { $ne: topicId },
  })
    .select('forumTopicId topicTitle participants.playerId')
    .lean<IAdventure[]>();
  const elsewhere = new Map<string, { forumTopicId: number; title?: string }>();
  for (const o of others) {
    for (const p of o.participants) {
      elsewhere.set(String(p.playerId), {
        forumTopicId: o.forumTopicId,
        ...(o.topicTitle ? { title: o.topicTitle } : {}),
      });
    }
  }
  return sheets.map((s): ICandidate => {
    const id = String(s._id);
    const ofNarrator = s.ownerForumUserId === adv.narratorForumUserId;
    const owned = ofNarrator || s.ownerForumUserId === actor!.forumUserId;
    const other = elsewhere.get(id);
    const state: CandidateState = inThis.has(id)
      ? 'inThis'
      : owned
        ? 'own'
        : other
          ? 'inOtherAdventure'
          : 'available';
    return {
      player: toPublic(s),
      state,
      ...(state === 'own'
        ? { ownedBy: ofNarrator ? ('narrator' as const) : ('actor' as const) }
        : {}),
      ...(state === 'inOtherAdventure' && other
        ? { otherAdventure: other }
        : {}),
    };
  });
}

// ── Participants ─────────────────────────────────────────

export async function addParticipant(
  topicId: number,
  playerId: string,
  actor: IAdventureActor | null
): Promise<IAdventureView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  if (adv.status !== 'active') {
    throw new AdventureError('Esta aventura já foi finalizada.', 409);
  }
  if (!OBJECT_ID.test(playerId)) {
    throw new AdventureError('Ficha não encontrada.', 404);
  }
  const sheet = await PlayerModel.findOne({ _id: playerId, ...APPROVED })
    .select('ownerForumUserId status')
    .lean<{ ownerForumUserId?: number; status?: string }>();
  if (!sheet) {
    const exists = await PlayerModel.exists({ _id: playerId });
    throw new AdventureError(
      exists
        ? 'Só fichas aprovadas podem entrar numa aventura.'
        : 'Ficha não encontrada.',
      exists ? 409 : 404
    );
  }
  if (
    typeof sheet.ownerForumUserId === 'number' &&
    (sheet.ownerForumUserId === actor!.forumUserId ||
      sheet.ownerForumUserId === adv.narratorForumUserId)
  ) {
    throw new AdventureError(
      'O narrador não pode pôr a própria ficha na aventura.',
      403
    );
  }
  await ensureIndexes();
  const pid = new Types.ObjectId(playerId);
  // The sheet takes the place of its owner's sheetless entry, keeping the
  // entry date so the alert channels do not treat it as a new arrival.
  const ownerId = sheet.ownerForumUserId;
  const watching =
    typeof ownerId === 'number'
      ? adv.watchers?.find((w) => w.forumUserId === ownerId)
      : undefined;
  try {
    const res = await Adventure.updateOne(
      {
        forumTopicId: topicId,
        status: 'active',
        'participants.playerId': { $ne: pid },
      },
      {
        $push: {
          participants: {
            playerId: pid,
            addedAt: new Date(),
            addedByForumUserId: actor!.forumUserId,
            ...(watching ? { watchingSince: watching.addedAt } : {}),
          },
        },
        ...(typeof ownerId === 'number'
          ? { $pull: { watchers: { forumUserId: ownerId } } }
          : {}),
      }
    );
    if (res.matchedCount === 0) {
      const now = await requireAdventure(topicId);
      if (now.status !== 'active') {
        throw new AdventureError('Esta aventura já foi finalizada.', 409);
      }
      throw new AdventureError('Esta ficha já está na aventura.', 409);
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const other = await Adventure.findOne({
      status: 'active',
      forumTopicId: { $ne: topicId },
      'participants.playerId': pid,
    })
      .select('forumTopicId topicTitle')
      .lean<IAdventure>();
    throw new AdventureError(
      `Esta ficha já está em outra aventura em andamento (${adventureLabel(
        other?.forumTopicId ?? 0,
        other?.topicTitle
      )}).`,
      409
    );
  }
  return toView(await requireAdventure(topicId), true);
}

/** Ids of the open ledger entries that hold this sheet. */
const openEntriesOf = (adv: IAdventure, playerId: string) =>
  (adv.ledger ?? [])
    .filter(
      (e) =>
        e.status === 'open' &&
        e.recipients.some((r) => String(r.playerId) === playerId)
    )
    .map((e) => String(e._id));

const heldError = (ids: string[]) =>
  new AdventureError(
    'Essa ficha tem lançamentos na aventura: apague ou edite os lançamentos dela antes de tirá-la do grupo.',
    409,
    { entryIds: ids }
  );

export async function removeParticipant(
  topicId: number,
  playerId: string,
  actor: IAdventureActor | null
): Promise<IAdventureView> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  if (adv.status !== 'active') {
    throw new AdventureError('Esta aventura já foi finalizada.', 409);
  }
  if (!OBJECT_ID.test(playerId)) {
    throw new AdventureError('Ficha não encontrada.', 404);
  }
  const held = openEntriesOf(adv, playerId);
  if (held.length) throw heldError(held);
  const pid = new Types.ObjectId(playerId);
  // The filter repeats the check so an entry created meanwhile wins the race.
  const res = await Adventure.updateOne(
    {
      forumTopicId: topicId,
      status: 'active',
      'participants.playerId': pid,
      ledger: {
        $not: {
          $elemMatch: { status: 'open', 'recipients.playerId': pid },
        },
      },
    },
    { $pull: { participants: { playerId: pid } } }
  );
  if (res.modifiedCount === 0) {
    const now = await requireAdventure(topicId);
    const heldNow = openEntriesOf(now, playerId);
    if (heldNow.length) throw heldError(heldNow);
    throw new AdventureError('Essa ficha não está no grupo.', 404);
  }
  return toView(await requireAdventure(topicId), true);
}

// ── Finish ───────────────────────────────────────────────

export interface IFinishInput {
  /**
   * Group XP. With `xpSources` it may be left out (NaN): it is then the sum
   * of the sources; if given, it must equal that sum.
   */
  xpAll: number;
  /** Named sources of the group XP (`[{ label, value }]`, at most 10). */
  xpSources?: unknown;
  /** Per-character override by sheet id; 0 allowed. */
  overrides?: Record<string, number>;
  /** Free individual XP `{ playerId: { xp, reason } }`; validated here. */
  bonus?: unknown;
  /** Mission gil of the whole group (default 0). */
  gilAll?: number;
  /** Per-character mission gil `{ playerId: gil }`; validated here. */
  gilOverrides?: unknown;
  /** `ledgerSeal` of the open entries the narrator reviewed (required). */
  ledgerSeal: string;
  /** Label of the receipt line in the sheet diary. */
  receiptLabel?: string;
  /** Forum post of the finish card (positive integer), kept on the round. */
  finishPostId?: number;
}

export interface IFinishLine {
  playerId: string;
  name: string;
  /** XP of the round (receipt + ledger + bonus). */
  xp: number;
  status: AdventureXpStatus;
  error?: string;
  /** Level reachable after the grant (the sheet seals it on its own). */
  earnedLevel?: number;
  sealedLevel?: number;
  canLevelUp?: boolean;
  /** Items and gil of the round; absent when there was nothing to deliver. */
  lootStatus?: AdventureLootStatus;
  lootError?: string;
  gil?: number;
  items?: { itemId: string; name: string; qty: number }[];
}

export interface IFinishSummary {
  view: IAdventureView;
  lines: IFinishLine[];
  /** Lines with the XP or the loot 'failed'. */
  failed: number;
}

/** One state for the whole line: failed beats pending beats granted. */
export function lineStatus(l: IFinishLine): AdventureXpStatus {
  const states = [l.status, ...(l.lootStatus ? [l.lootStatus] : [])];
  return states.includes('failed')
    ? 'failed'
    : states.includes('pending')
      ? 'pending'
      : 'granted';
}

function reasonOf(adv: Pick<IAdventure, 'forumTopicId' | 'topicTitle'>) {
  return `Aventura: ${adventureLabel(adv.forumTopicId, adv.topicTitle)}`;
}

type Kind = 'xp' | 'loot';

/** Bookkeeping of one payout of one participant (`xpStatus`/`lootStatus`). */
const markPart = (
  advId: Types.ObjectId,
  playerId: Types.ObjectId,
  kind: Kind,
  status: AdventureXpStatus,
  error?: string
) =>
  Adventure.updateOne(
    { _id: advId },
    {
      $set: {
        [`participants.$[p].${kind}Status`]: status,
        ...(error ? { [`participants.$[p].${kind}Error`]: error } : {}),
      },
      ...(status === 'granted'
        ? { $unset: { [`participants.$[p].${kind}Error`]: '' } }
        : {}),
    },
    { arrayFilters: [{ 'p.playerId': playerId }] }
  );

type XpPatch = Pick<
  IFinishLine,
  'status' | 'error' | 'earnedLevel' | 'sealedLevel' | 'canLevelUp'
>;
type LootPatch = Pick<IFinishLine, 'lootStatus' | 'lootError'>;

const toItemLines = (items?: IAdventureItemLine[]) =>
  (items ?? []).map((i) => ({
    itemId: String(i.itemId),
    name: i.name,
    qty: i.qty,
  }));

/**
 * Keeps the stored round of a participant in step with the payout (status,
 * error, level reached). Best effort: the delivery already happened, so a
 * failed write here is logged and never throws. `null` removes the field.
 */
async function syncRoundPart(
  adv: Pick<IAdventure, '_id' | 'round'>,
  playerId: Types.ObjectId,
  fields: Record<string, string | number | null>
) {
  if (!adv.round) return;
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ''> = {};
  for (const [key, value] of Object.entries(fields)) {
    const path = `rounds.$[r].participants.$[p].${key}`;
    if (value === null) $unset[path] = '';
    else $set[path] = value;
  }
  try {
    await Adventure.updateOne(
      { _id: adv._id },
      {
        ...(Object.keys($set).length ? { $set } : {}),
        ...(Object.keys($unset).length ? { $unset } : {}),
      },
      {
        arrayFilters: [{ 'r.round': adv.round }, { 'p.playerId': playerId }],
      }
    );
  } catch (error) {
    console.error('Adventure round: sync failed:', error);
  }
}

/** Catalog icons by item id (null when the item has none or is gone). */
async function itemIcons(ids: string[]) {
  const unique = [...new Set(ids)].filter((i) => OBJECT_ID.test(i));
  if (!unique.length) return new Map<string, string>();
  const docs = await ItemModel.find({ _id: { $in: unique } })
    .select('icon')
    .lean<{ _id: Types.ObjectId; icon?: string | null }[]>();
  return new Map(
    docs.flatMap((d) => (d.icon ? [[String(d._id), d.icon] as const] : []))
  );
}

interface ISheetSnapshot {
  _id: Types.ObjectId;
  name?: string;
  class?: string;
  level?: number;
  image?: string;
  ownerUsername?: string;
}

/**
 * The record of one finish: who was there (name, class and level as they
 * were), what each one gets and where it came from. Starts 'pending'; the
 * payouts update it.
 */
async function buildRound(args: {
  round: number;
  finishedAt: Date;
  actor: IAdventureActor;
  finishPostId?: number;
  receiptLabel?: string;
  xpAll: number;
  xpSources?: IXpSource[];
  gilAll: number;
  adv: IAdventure;
  totals: ReturnType<typeof participantTotals>;
}): Promise<IAdventureRound> {
  const { adv, totals } = args;
  const ids = adv.participants.map((p) => p.playerId);
  const sheets = new Map(
    (
      await PlayerModel.find({ _id: { $in: ids } })
        .select('name class level image ownerUsername')
        .lean<ISheetSnapshot[]>()
    ).map((d) => [String(d._id), d])
  );
  const icons = await itemIcons(
    Object.values(totals).flatMap((t) => t.itemOrigins.map((i) => i.itemId))
  );
  const oid = (v?: string) => (v ? new Types.ObjectId(v) : undefined);
  const participants = adv.participants.map((p): IRoundParticipant => {
    const id = String(p.playerId);
    const t = totals[id];
    const sheet = sheets.get(id);
    const hasLoot = t.items.length > 0 || t.gil > 0;
    return {
      playerId: p.playerId,
      name: sheet?.name ?? '',
      ...(sheet?.class ? { className: sheet.class } : {}),
      level: Math.max(1, Math.floor(Number(sheet?.level) || 1)),
      ...(sheet?.ownerUsername ? { ownerUsername: sheet.ownerUsername } : {}),
      ...(sheet?.image ? { image: sheet.image } : {}),
      xp: t.xp,
      xpLines: t.xpOrigins.map((l) => ({
        line: l.line,
        value: l.value,
        scope: l.scope,
        kind: l.kind,
        ...(l.entryId ? { entryId: oid(l.entryId) } : {}),
        ...(l.forumPostId !== undefined ? { forumPostId: l.forumPostId } : {}),
      })),
      gil: t.gil,
      gilLines: t.gilOrigins.map((l) => ({
        value: l.value,
        source: l.source,
        scope: l.scope,
        ...(l.entryId ? { entryId: oid(l.entryId) } : {}),
        ...(l.forumPostId !== undefined ? { forumPostId: l.forumPostId } : {}),
        ...(l.reason ? { reason: l.reason } : {}),
      })),
      items: t.itemOrigins.map((i) => ({
        itemId: new Types.ObjectId(i.itemId),
        name: i.name,
        qty: i.qty,
        ...(icons.has(i.itemId) ? { icon: icons.get(i.itemId) } : {}),
        ...(i.entryId ? { entryId: oid(i.entryId) } : {}),
        ...(i.forumPostId !== undefined ? { forumPostId: i.forumPostId } : {}),
      })),
      xpStatus: 'pending',
      ...(hasLoot ? { lootStatus: 'pending' as const } : {}),
    };
  });
  const sources = roundSources({
    entries: adv.ledger ?? [],
    xpAll: args.xpAll,
    receiptLabel: args.receiptLabel,
    xpSources: args.xpSources,
    gilAll: args.gilAll,
    playerIds: ids.map(String),
  }).map(({ entryId, recipients, ...x }) => ({
    ...x,
    recipients:
      recipients === 'all'
        ? ('all' as const)
        : recipients.map((r) => new Types.ObjectId(r)),
    ...(entryId ? { entryId: oid(entryId) } : {}),
  }));
  return {
    round: args.round,
    finishedAt: args.finishedAt,
    finishedByForumUserId: args.actor.forumUserId,
    ...(args.finishPostId !== undefined
      ? { finishPostId: args.finishPostId }
      : {}),
    ...(args.receiptLabel ? { receiptLabel: args.receiptLabel } : {}),
    sources,
    participants,
  };
}

/** Line of a participant from what is stored (the payouts patch it). */
async function baseLine(part: IAdventureParticipant): Promise<IFinishLine> {
  const sheet = await PlayerModel.findById(part.playerId)
    .select('name')
    .lean<{ name?: string }>();
  return {
    playerId: String(part.playerId),
    name: sheet?.name ?? '',
    xp: part.xpAwarded ?? 0,
    status: part.xpStatus ?? 'granted',
    ...(part.lootStatus ? { lootStatus: part.lootStatus } : {}),
    ...(part.gilAwarded ? { gil: part.gilAwarded } : {}),
    ...(part.itemsAwarded?.length
      ? { items: toItemLines(part.itemsAwarded) }
      : {}),
  };
}

/**
 * Grants the xp of ONE participant that this call claimed (`from` -> pending).
 * Claiming is atomic, so two requests never grant the same participant twice.
 * The stored `xpLines` are what is written to the sheet diary, so a retry
 * repeats the same delivery.
 */
async function grantClaimed(
  adv: IAdventure,
  part: IAdventureParticipant,
  actor: IAdventureActor
): Promise<XpPatch> {
  const patch = await grantClaimedInner(adv, part, actor);
  await syncRoundPart(adv, part.playerId, {
    xpStatus: patch.status,
    xpError: patch.error ?? null,
    ...(patch.earnedLevel !== undefined &&
    patch.sealedLevel !== undefined &&
    patch.earnedLevel > patch.sealedLevel
      ? { levelUnlocked: patch.earnedLevel }
      : {}),
  });
  return patch;
}

async function grantClaimedInner(
  adv: IAdventure,
  part: IAdventureParticipant,
  actor: IAdventureActor
): Promise<XpPatch> {
  const xp = part.xpAwarded ?? 0;
  const patch: XpPatch = { status: 'granted' };
  // After a successful grant a failed bookkeeping write must NEVER become
  // 'failed' (a retry would grant again): it stays 'pending', which the retry
  // reconciles against the event the grant left in the sheet history.
  const markGranted = async () => {
    try {
      await markPart(adv._id, part.playerId, 'xp', 'granted');
    } catch (error) {
      console.error('Adventure xp: granted but mark failed:', error);
      patch.status = 'pending';
      patch.error =
        'A XP foi entregue, mas o registro não foi salvo. Use "Reenviar".';
    }
  };
  if (xp <= 0) {
    await markGranted();
    return patch;
  }
  try {
    const result = await grantAdventureXp(
      String(part.playerId),
      {
        amount: xp,
        reason: reasonOf(adv),
        ...(part.xpLines?.length
          ? {
              lines: part.xpLines.map((l) => ({
                line: l.line,
                value: l.value,
              })),
            }
          : {}),
        adventureId: adv._id,
      },
      actor
    );
    patch.earnedLevel = result.earned;
    patch.sealedLevel = result.level;
    patch.canLevelUp = result.earned > result.level;
  } catch (error) {
    const message =
      error instanceof LevelUpError
        ? error.message
        : 'Erro interno ao conceder a XP.';
    if (!(error instanceof LevelUpError)) console.error('Adventure xp:', error);
    await markPart(adv._id, part.playerId, 'xp', 'failed', message);
    return { status: 'failed', error: message };
  }
  await markGranted();
  return patch;
}

/** Same as `grantClaimed`, for the items and gil of the round. */
async function grantLootClaimed(
  adv: IAdventure,
  part: IAdventureParticipant,
  actor: IAdventureActor
): Promise<LootPatch> {
  const patch = await grantLootClaimedInner(adv, part, actor);
  await syncRoundPart(adv, part.playerId, {
    ...(patch.lootStatus ? { lootStatus: patch.lootStatus } : {}),
    lootError: patch.lootError ?? null,
  });
  return patch;
}

async function grantLootClaimedInner(
  adv: IAdventure,
  part: IAdventureParticipant,
  actor: IAdventureActor
): Promise<LootPatch> {
  const patch: LootPatch = { lootStatus: 'granted' };
  try {
    await grantAdventureLoot(
      String(part.playerId),
      {
        items: toItemLines(part.itemsAwarded),
        gil: part.gilAwarded ?? 0,
        reason: reasonOf(adv),
        adventureId: adv._id,
      },
      actor
    );
  } catch (error) {
    const message =
      error instanceof LootError
        ? error.message
        : 'Erro interno ao entregar os itens.';
    if (!(error instanceof LootError)) console.error('Adventure loot:', error);
    await markPart(adv._id, part.playerId, 'loot', 'failed', message);
    return { lootStatus: 'failed', lootError: message };
  }
  try {
    await markPart(adv._id, part.playerId, 'loot', 'granted');
  } catch (error) {
    console.error('Adventure loot: delivered but mark failed:', error);
    return {
      lootStatus: 'pending',
      lootError:
        'Os itens foram entregues, mas o registro não foi salvo. Use "Reenviar".',
    };
  }
  return patch;
}

/** Keys lowercased into a null-prototype map (ids were already validated). */
function lowerKeys<T>(raw: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = Object.create(null);
  for (const [k, v] of Object.entries(raw)) out[k.toLowerCase()] = v;
  return out;
}

const bad = (message: string) => new AdventureError(message, 400);

export async function finishAdventure(
  topicId: number,
  actor: IAdventureActor | null,
  input: IFinishInput
): Promise<IFinishSummary> {
  const first = await requireAdventure(topicId);
  requireEditor(actor, first);
  if (typeof input.ledgerSeal !== 'string') {
    throw bad('Falta o selo dos lançamentos. Reabra o recibo e tente de novo.');
  }
  let xpAll = input.xpAll;
  let xpSources: IXpSource[] | undefined;
  if (input.xpSources !== undefined) {
    const parsed = parseXpSources(input.xpSources);
    if (!parsed.ok) throw bad(parsed.error);
    xpSources = parsed.value;
    const sum = xpSources.reduce((n, s) => n + s.value, 0);
    if (Number.isNaN(xpAll)) xpAll = sum;
    else if (xpAll !== sum) {
      throw bad('A soma das fontes de XP não bate com o XP do grupo.');
    }
  }
  if (!validXp(xpAll) || xpAll > XP_GRANT_MAX) {
    throw bad('Informe uma XP válida para todos.');
  }
  const overrides = lowerKeys(input.overrides ?? {});
  for (const [id, value] of Object.entries(overrides)) {
    if (!OBJECT_ID.test(id) || !validXp(value) || value > XP_GRANT_MAX) {
      throw bad('Há uma XP inválida num ajuste individual.');
    }
  }
  const bonus = parseBonus(input.bonus);
  if (!bonus.ok) throw bad(bonus.error);
  const gilOverrides = parseGilOverrides(input.gilOverrides);
  if (!gilOverrides.ok) throw bad(gilOverrides.error);
  const gilAll = input.gilAll ?? 0;
  if (
    typeof gilAll !== 'number' ||
    !Number.isInteger(gilAll) ||
    gilAll < 0 ||
    gilAll > GIL_GRANT_MAX
  ) {
    throw bad(`O gil da missão vai de 0 a ${GIL_GRANT_MAX}.`);
  }
  let receiptLabel: string | undefined;
  if (input.receiptLabel !== undefined) {
    if (typeof input.receiptLabel !== 'string') throw bad('Título inválido.');
    receiptLabel = input.receiptLabel.trim() || undefined;
    if (receiptLabel && receiptLabel.length > REASON_MAX) {
      throw bad(`O título do recibo tem no máximo ${REASON_MAX} caracteres.`);
    }
  }

  if (input.finishPostId !== undefined) {
    if (
      typeof input.finishPostId !== 'number' ||
      !Number.isInteger(input.finishPostId) ||
      input.finishPostId < 1 ||
      input.finishPostId > Number.MAX_SAFE_INTEGER
    ) {
      throw bad('Mensagem do fórum inválida.');
    }
  }

  // The atomic transition: only the request that flips active -> finished
  // (matching the version it read) goes on to grant. A concurrent edit of the
  // participants or the ledger changes `updatedAt`, so the read is repeated.
  let claimed: IAdventure | null = null;
  for (let attempt = 0; attempt < 3 && !claimed; attempt += 1) {
    const adv = await requireAdventure(topicId);
    if (adv.status !== 'active') {
      throw new AdventureError('Esta aventura já foi finalizada.', 409);
    }
    if (!adv.participants.length) {
      throw new AdventureError(
        adv.watchers?.length
          ? 'Adicione ao menos um personagem. Jogadores sem ficha só recebem avisos, não XP nem itens.'
          : 'Adicione ao menos um personagem.',
        409
      );
    }
    const ledger = adv.ledger ?? [];
    if (ledgerSeal(ledger) !== input.ledgerSeal) {
      throw new AdventureError(
        'Os lançamentos mudaram desde que você abriu o recibo. Nada foi entregue.',
        409
      );
    }
    const ids = new Set(adv.participants.map((p) => String(p.playerId)));
    if (Object.keys(overrides).some((id) => !ids.has(id))) {
      throw bad('Ajuste de XP para quem não participa.');
    }
    if (Object.keys(bonus.value).some((id) => !ids.has(id))) {
      throw bad('Bônus de XP para quem não participa.');
    }
    if (Object.keys(gilOverrides.value).some((id) => !ids.has(id))) {
      throw bad('Ajuste de gil para quem não participa.');
    }
    // The owner of a sheet is always a player: nobody pays themselves.
    const owners = await PlayerModel.find({
      _id: { $in: adv.participants.map((p) => p.playerId) },
      ownerForumUserId: actor!.forumUserId,
    })
      .select('_id')
      .lean();
    if (owners.length) {
      throw new AdventureError(
        'Você é dono de uma ficha deste grupo e não pode finalizar a aventura: o dono de uma ficha é sempre jogador. Peça a outro narrador ou à staff.',
        403
      );
    }

    const totals = participantTotals({
      entries: ledger,
      receipt: {
        xpAll,
        xpOverrides: overrides,
        line: receiptLabel,
        sources: xpSources,
      },
      bonus: bonus.value,
      gilAll,
      gilOverrides: gilOverrides.value,
      playerIds: [...ids],
    });
    for (const id of ids) {
      if (totals[id].xp > XP_GRANT_MAX) {
        throw bad(
          `O total de XP de um personagem passa de ${XP_GRANT_MAX}. Reduza o recibo, os lançamentos ou o bônus.`
        );
      }
      if (totals[id].gil > GIL_GRANT_MAX) {
        throw bad(
          `O total de gil de um personagem passa de ${GIL_GRANT_MAX}. Reduza o gil da missão ou dos lançamentos.`
        );
      }
    }

    const startedAt = new Date();
    const round = (adv.round ?? 0) + 1;
    // Rebuilt from scratch: a round never inherits the state of the last one.
    const participants = adv.participants.map((p) => {
      const t = totals[String(p.playerId)];
      const hasLoot = t.items.length > 0 || t.gil > 0;
      return {
        playerId: p.playerId,
        addedAt: p.addedAt,
        addedByForumUserId: p.addedByForumUserId,
        xpAwarded: t.xp,
        ...(t.xpLines.length ? { xpLines: t.xpLines } : {}),
        xpStatus: 'pending' as const,
        xpPendingSince: startedAt,
        ...(t.gil > 0 ? { gilAwarded: t.gil } : {}),
        ...(t.items.length
          ? {
              itemsAwarded: t.items.map((i) => ({
                itemId: new Types.ObjectId(i.itemId),
                name: i.name,
                qty: i.qty,
              })),
            }
          : {}),
        ...(hasLoot
          ? { lootStatus: 'pending' as const, lootPendingSince: startedAt }
          : {}),
      };
    });
    const hasOpen = ledger.some((e) => e.status === 'open');
    const roundDoc = await buildRound({
      round,
      finishedAt: startedAt,
      actor: actor!,
      ...(input.finishPostId !== undefined
        ? { finishPostId: input.finishPostId }
        : {}),
      receiptLabel,
      xpAll,
      xpSources,
      gilAll,
      adv,
      totals,
    });
    claimed = await Adventure.findOneAndUpdate(
      { _id: adv._id, status: 'active', updatedAt: adv.updatedAt },
      {
        // Append-only: the round is written in the same step as the claim.
        $push: { rounds: roundDoc },
        $set: {
          status: 'finished',
          finishedAt: startedAt,
          finishedByForumUserId: actor!.forumUserId,
          participants,
          round,
          ...(hasOpen
            ? {
                'ledger.$[e].status': 'settled',
                'ledger.$[e].settledRound': round,
              }
            : {}),
        },
      },
      {
        returnDocument: 'after',
        ...(hasOpen ? { arrayFilters: [{ 'e.status': 'open' }] } : {}),
      }
    ).lean<IAdventure>();
  }
  if (!claimed) {
    const now = await requireAdventure(topicId);
    throw new AdventureError(
      now.status !== 'active'
        ? 'Esta aventura já foi finalizada.'
        : 'A aventura mudou. Tente de novo.',
      409
    );
  }

  const lines: IFinishLine[] = [];
  try {
    for (const part of claimed.participants) {
      const line = await baseLine(part);
      Object.assign(line, await grantClaimed(claimed, part, actor!));
      if (part.lootStatus === 'pending') {
        Object.assign(line, await grantLootClaimed(claimed, part, actor!));
      }
      lines.push(line);
    }
  } finally {
    // Logged even if a delivery throws, with what was completed so far.
    if (lines.length) await recordPayoutLog('finish', claimed, actor!, lines);
  }
  return summarize(topicId, lines);
}

/** The audit entry of a finish: the round, then one change per sheet. */
const payoutChanges = (adv: IAdventure, lines: IFinishLine[]) => {
  const round = adv.round;
  const stored = (adv.rounds ?? []).find((r) => r.round === round);
  return [
    ...(stored
      ? [
          {
            field: 'round',
            after: {
              round: stored.round,
              ...(stored.receiptLabel
                ? { receiptLabel: stored.receiptLabel }
                : {}),
              ...(stored.finishPostId !== undefined
                ? { finishPostId: stored.finishPostId }
                : {}),
              sources: stored.sources.map((x) => ({
                line: x.line,
                unit: x.unit,
                value: x.value,
                kind: x.kind,
                ...(x.entryId ? { entryId: String(x.entryId) } : {}),
                ...(x.forumPostId !== undefined
                  ? { forumPostId: x.forumPostId }
                  : {}),
              })),
            },
          },
        ]
      : []),
    ...lines.map((l) => ({
      field: `sheet:${l.playerId}`,
      after: {
        ...(round !== undefined ? { round } : {}),
        status: lineStatus(l),
        xp: l.xp,
        ...(l.gil ? { gil: l.gil } : {}),
        ...(l.items
          ? { items: l.items.map((i) => ({ name: i.name, qty: i.qty })) }
          : {}),
      },
    })),
  ];
};

function recordPayoutLog(
  action: 'finish',
  adv: IAdventure,
  actor: IAdventureActor,
  lines: IFinishLine[]
) {
  return recordAdventureLog({
    adventureId: adv._id as Types.ObjectId,
    forumTopicId: adv.forumTopicId,
    action,
    via: 'embed',
    byUsername: actor.username,
    byForumUserId: actor.forumUserId,
    changes: payoutChanges(adv, lines),
  });
}

async function summarize(
  topicId: number,
  lines: IFinishLine[]
): Promise<IFinishSummary> {
  return {
    view: await toView(await requireAdventure(topicId), true),
    lines,
    failed: lines.filter((l) => lineStatus(l) === 'failed').length,
  };
}

export { STALE_PENDING_MS };

/**
 * Atomic claim of a payout for a retry: 'failed' -> 'pending', or a stale
 * 'pending' renewed. A parallel retry loses (the filter repeats the state
 * and, for a stale one, the old timestamp).
 */
async function claimRetry(
  adv: IAdventure,
  part: IAdventureParticipant,
  kind: Kind,
  stale: boolean
) {
  const status = kind === 'xp' ? part.xpStatus : part.lootStatus;
  const since = kind === 'xp' ? part.xpPendingSince : part.lootPendingSince;
  const res = await Adventure.updateOne(
    {
      _id: adv._id,
      status: 'finished',
      participants: {
        $elemMatch: {
          playerId: part.playerId,
          [`${kind}Status`]: status,
          ...(stale
            ? since
              ? { [`${kind}PendingSince`]: since }
              : { [`${kind}PendingSince`]: { $exists: false } }
            : {}),
        },
      },
    },
    {
      $set: {
        [`participants.$.${kind}Status`]: 'pending',
        [`participants.$.${kind}PendingSince`]: new Date(),
      },
    }
  );
  return res.matchedCount > 0;
}

/**
 * Resends the XP / items / gil of the LAST round that are 'failed' and
 * reconciles stale 'pending' ones, repeating exactly what was stored on the
 * participant (nothing is recomputed). A stale pending is only re-delivered
 * when the sheet history has no event of THIS adventure created since the
 * pending began (the event carries `adventureId`); if it has, the payout is
 * just marked granted.
 */
export async function retryFailedPayouts(
  topicId: number,
  actor: IAdventureActor | null
): Promise<IFinishSummary> {
  const adv = await requireAdventure(topicId);
  requireEditor(actor, adv);
  if (adv.status !== 'finished') {
    throw new AdventureError('A aventura ainda não foi finalizada.', 409);
  }
  const lines: IFinishLine[] = [];
  const now = Date.now();
  for (const part of adv.participants) {
    let line: IFinishLine | null = null;
    const ensureLine = async () => (line ??= await baseLine(part));

    const xpStale = isStalePending(part, now);
    if (
      (part.xpStatus === 'failed' || xpStale) &&
      (await claimRetry(adv, part, 'xp', xpStale))
    ) {
      const l = await ensureLine();
      const since = part.xpPendingSince ?? adv.finishedAt ?? adv.createdAt;
      const event = xpStale
        ? await PlayerEventModel.findOne({
            playerId: part.playerId,
            adventureId: adv._id,
            kind: 'grant',
            at: { $gte: new Date(since) },
          })
            .select('amount')
            .lean<{ amount?: number }>()
        : null;
      if (event) {
        await Adventure.updateOne(
          { _id: adv._id },
          {
            $set: {
              'participants.$[p].xpStatus': 'granted',
              ...(event.amount !== undefined
                ? { 'participants.$[p].xpAwarded': event.amount }
                : {}),
            },
            $unset: { 'participants.$[p].xpError': '' },
          },
          { arrayFilters: [{ 'p.playerId': part.playerId }] }
        );
        l.status = 'granted';
        l.xp = event.amount ?? part.xpAwarded ?? 0;
        delete l.error;
        await syncRoundPart(adv, part.playerId, {
          xpStatus: 'granted',
          xpError: null,
          ...(event.amount !== undefined ? { xp: event.amount } : {}),
        });
      } else {
        Object.assign(l, await grantClaimed(adv, part, actor!));
      }
    }

    const lootStale = isStalePendingLoot(part, now);
    if (
      (part.lootStatus === 'failed' || lootStale) &&
      (await claimRetry(adv, part, 'loot', lootStale))
    ) {
      const l = await ensureLine();
      const since = part.lootPendingSince ?? adv.finishedAt ?? adv.createdAt;
      if (
        lootStale &&
        (await lootEventExists(String(part.playerId), adv._id, since))
      ) {
        await Adventure.updateOne(
          { _id: adv._id },
          {
            $set: { 'participants.$[p].lootStatus': 'granted' },
            $unset: { 'participants.$[p].lootError': '' },
          },
          { arrayFilters: [{ 'p.playerId': part.playerId }] }
        );
        l.lootStatus = 'granted';
        delete l.lootError;
        await syncRoundPart(adv, part.playerId, {
          lootStatus: 'granted',
          lootError: null,
        });
      } else {
        Object.assign(l, await grantLootClaimed(adv, part, actor!));
      }
    }
    if (line) lines.push(line);
  }
  return summarize(topicId, lines);
}

// ── Reopen ───────────────────────────────────────────────

/**
 * Admin only. State change only: what was already delivered stays, and the
 * ledger entries already settled are never paid again. The participant fields
 * (xp/gil/items and their statuses) describe the LAST round; the next finish
 * rebuilds them from scratch.
 */
export async function reopenAdventure(
  topicId: number,
  actor: IAdventureActor | null
): Promise<IAdventureView> {
  if (!actor) throw new AdventureError('Entre com a sua conta do fórum.', 401);
  if (!canReopenAdventure(actor)) {
    throw new AdventureError('Só um admin pode reabrir uma aventura.', 403);
  }
  const adv = await requireAdventure(topicId);
  if (adv.status !== 'finished') {
    throw new AdventureError('Esta aventura não está finalizada.', 409);
  }
  const inFlight = adv.participants.filter(
    (p) => p.xpStatus === 'pending' || p.lootStatus === 'pending'
  );
  if (inFlight.length) {
    throw new AdventureError(
      inFlight.every(
        (p) =>
          (p.xpStatus !== 'pending' || isStalePending(p)) &&
          (p.lootStatus !== 'pending' || isStalePendingLoot(p))
      )
        ? 'Não dá para reabrir: há entregas a caminho. Use "reenviar" (Reenviar entregas do grupo) primeiro para conferir e concluir a entrega.'
        : 'Não dá para reabrir: a entrega de XP, itens e gil ainda está em andamento. Aguarde alguns minutos.',
      409
    );
  }
  if (
    adv.participants.some(
      (p) => p.xpStatus === 'failed' || p.lootStatus === 'failed'
    )
  ) {
    throw new AdventureError(
      'Não dá para reabrir: há entregas que falharam. Reenvie ou resolva antes de reabrir.',
      409
    );
  }
  await ensureIndexes();
  const ids = adv.participants.map((p) => p.playerId);
  const clash = await Adventure.findOne({
    status: 'active',
    'participants.playerId': { $in: ids },
  })
    .select('forumTopicId topicTitle participants.playerId')
    .lean<IAdventure>();
  if (clash) {
    const taken = clash.participants.find((p) =>
      ids.some((i) => String(i) === String(p.playerId))
    );
    const sheet = taken
      ? await PlayerModel.findById(taken.playerId)
          .select('name')
          .lean<{ name?: string }>()
      : null;
    throw new AdventureError(
      `Não dá para reabrir: ${sheet?.name || 'uma das fichas'} já está em outra aventura em andamento (${adventureLabel(
        clash.forumTopicId,
        clash.topicTitle
      )}).`,
      409
    );
  }
  try {
    const res = await Adventure.updateOne(
      { _id: adv._id, status: 'finished' },
      {
        $set: { status: 'active' },
        // The cached post round is stale after a pause.
        $unset: {
          finishedAt: '',
          finishedByForumUserId: '',
          postWatch: '',
          startNotice: '',
        },
      }
    );
    if (res.matchedCount === 0) {
      throw new AdventureError('Esta aventura não está finalizada.', 409);
    }
  } catch (error) {
    // A race with the check above: the unique index is the final word.
    if (isDuplicateKey(error)) {
      throw new AdventureError(
        'Não dá para reabrir: uma das fichas entrou em outra aventura em andamento.',
        409
      );
    }
    throw error;
  }
  return toView(await requireAdventure(topicId), true);
}

// ── Profile list ─────────────────────────────────────────

export interface IUserAdventure {
  forumTopicId: number;
  topicTitle?: string;
  status: AdventureStatus;
  finishedAt?: string;
  narrator: { forumUserId: number; username: string };
  /** This user ran it. */
  asNarrator: boolean;
  /** Characters of this user in it, with the xp received when finished. */
  myCharacters: {
    player: IPublicSheet;
    xpAwarded?: number;
    /** Delivery state, only when the adventure is finished. */
    xpStatus?: AdventureXpStatus;
    /** Planned amount while the XP is not delivered (pending/failed). */
    xpPlanned?: number;
    /** Items and gil delivery state, only when finished. */
    lootStatus?: AdventureLootStatus;
  }[];
  participants: IPublicSheet[];
}

export async function listAdventuresForUser(
  forumUserId: number
): Promise<IUserAdventure[]> {
  const owned = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    ...APPROVED,
  })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>();
  const ownedIds = new Set(owned.map((p) => String(p._id)));
  const advs = await Adventure.find({
    $or: [
      { narratorForumUserId: forumUserId },
      { 'participants.playerId': { $in: owned.map((p) => p._id) } },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean<IAdventure[]>();
  const sheets = await loadSheets(
    advs.flatMap((a) => a.participants.map((p) => p.playerId))
  );
  return advs.map((a): IUserAdventure => {
    const resolved = a.participants.flatMap((p) => {
      const s = sheets.get(String(p.playerId));
      return s ? [{ part: p, sheet: toPublic(s) }] : [];
    });
    return {
      forumTopicId: a.forumTopicId,
      ...(a.topicTitle ? { topicTitle: a.topicTitle } : {}),
      status: a.status,
      ...(a.finishedAt
        ? { finishedAt: new Date(a.finishedAt).toISOString() }
        : {}),
      narrator: {
        forumUserId: a.narratorForumUserId,
        username: a.narratorUsername,
      },
      asNarrator: a.narratorForumUserId === forumUserId,
      myCharacters: resolved
        .filter((r) => ownedIds.has(r.sheet._id))
        .map((r) => ({
          player: r.sheet,
          ...(a.status === 'finished' &&
          r.part.xpStatus === 'granted' &&
          r.part.xpAwarded !== undefined
            ? { xpAwarded: r.part.xpAwarded }
            : {}),
          ...(a.status === 'finished' && r.part.xpStatus
            ? { xpStatus: r.part.xpStatus }
            : {}),
          ...(a.status === 'finished' && r.part.lootStatus
            ? { lootStatus: r.part.lootStatus }
            : {}),
          ...(a.status === 'finished' &&
          r.part.xpStatus !== 'granted' &&
          r.part.xpAwarded !== undefined
            ? { xpPlanned: r.part.xpAwarded }
            : {}),
        })),
      participants: resolved.map((r) => r.sheet),
    };
  });
}

/** Narrator id of a topic's adventure, or null when there is none. */
export async function findAdventureNarrator(
  topicId: number
): Promise<number | null> {
  const adv = await Adventure.findOne({ forumTopicId: topicId })
    .select('narratorForumUserId')
    .lean<{ narratorForumUserId: number }>();
  return adv ? adv.narratorForumUserId : null;
}
