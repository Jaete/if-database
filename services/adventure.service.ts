import { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import type {
  AdventureStatus,
  AdventureXpStatus,
  IAdventure,
} from '../db/adventures/adventure';
import {
  adventureLabel,
  canCreateAdventure,
  canEditAdventure,
  canReopenAdventure,
  escapeRegex,
  extractTopicTitle,
  isStalePending,
  parseTopicId,
  STALE_PENDING_MS,
  validXp,
} from '../lib/adventure';
import { parseRole } from '../lib/roles';
import { getEmbedSession } from './embedAuth.service';
import { fetchTopicHtml } from './forumSheet.service';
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
}

export interface IAdventureView {
  forumTopicId: number;
  topicTitle?: string;
  narrator: { forumUserId: number; username: string };
  status: AdventureStatus;
  createdAt: string;
  finishedAt?: string;
  participants: IAdventureParticipantView[];
}

async function toView(
  adv: IAdventure,
  includeErrors: boolean
): Promise<IAdventureView> {
  const sheets = await loadSheets(adv.participants.map((p) => p.playerId));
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

export async function requireAdventure(topicId: number) {
  const adv = await findDoc(topicId);
  if (!adv) throw new AdventureError('Aventura não encontrada.', 404);
  return adv;
}

function requireEditor(actor: IAdventureActor | null, adv: IAdventure) {
  if (!actor) throw new AdventureError('Entre com a sua conta do fórum.', 401);
  if (!canEditAdventure(actor, adv)) {
    throw new AdventureError(
      'Só o narrador desta aventura ou a staff pode alterá-la.',
      403
    );
  }
}

// ── Create ───────────────────────────────────────────────

export async function readTopicTitle(
  topicId: number
): Promise<string | undefined> {
  try {
    const html = await fetchTopicHtml(`${FORUM_BASE}/t${topicId}-`);
    return extractTopicTitle(html) ?? undefined;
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
  'available' | 'inThis' | 'inOtherAdventure' | 'own';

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
          },
        },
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
  const res = await Adventure.updateOne(
    {
      forumTopicId: topicId,
      status: 'active',
      'participants.playerId': new Types.ObjectId(playerId),
    },
    { $pull: { participants: { playerId: new Types.ObjectId(playerId) } } }
  );
  if (res.modifiedCount === 0) {
    throw new AdventureError('Essa ficha não está no grupo.', 404);
  }
  return toView(await requireAdventure(topicId), true);
}

// ── Finish ───────────────────────────────────────────────

export interface IFinishInput {
  xpAll: number;
  /** Per-character override by sheet id; 0 allowed. */
  overrides?: Record<string, number>;
}

export interface IFinishLine {
  playerId: string;
  name: string;
  xp: number;
  status: AdventureXpStatus;
  error?: string;
  /** Level reachable after the grant (the sheet seals it on its own). */
  earnedLevel?: number;
  sealedLevel?: number;
  canLevelUp?: boolean;
}

export interface IFinishSummary {
  view: IAdventureView;
  lines: IFinishLine[];
  failed: number;
}

function reasonOf(adv: Pick<IAdventure, 'forumTopicId' | 'topicTitle'>) {
  return `Aventura: ${adventureLabel(adv.forumTopicId, adv.topicTitle)}`;
}

/**
 * Grants the xp of ONE participant that this call claimed (`from` -> pending).
 * Claiming is atomic, so two requests never grant the same participant twice.
 */
async function grantClaimed(
  adv: IAdventure,
  playerId: Types.ObjectId,
  xp: number,
  actor: IAdventureActor
): Promise<IFinishLine> {
  const sheet = await PlayerModel.findById(playerId)
    .select('name')
    .lean<{ name?: string }>();
  const line: IFinishLine = {
    playerId: String(playerId),
    name: sheet?.name ?? '',
    xp,
    status: 'granted',
  };
  const mark = (status: AdventureXpStatus, error?: string) =>
    Adventure.updateOne(
      { _id: adv._id },
      {
        $set: {
          'participants.$[p].xpStatus': status,
          ...(error ? { 'participants.$[p].xpError': error } : {}),
        },
        ...(status === 'granted'
          ? { $unset: { 'participants.$[p].xpError': '' } }
          : {}),
      },
      { arrayFilters: [{ 'p.playerId': playerId }] }
    );
  // After a successful grant a failed bookkeeping write must NEVER become
  // 'failed' (a retry would grant again): it stays 'pending', which the retry
  // reconciles against the event the grant left in the sheet history.
  const markGranted = async () => {
    try {
      await mark('granted');
    } catch (error) {
      console.error('Adventure xp: granted but mark failed:', error);
      line.status = 'pending';
      line.error =
        'A XP foi entregue, mas o registro não foi salvo. Use "Reenviar XP do grupo".';
    }
  };
  if (xp <= 0) {
    await markGranted();
    return line;
  }
  try {
    const result = await grantAdventureXp(
      String(playerId),
      { amount: xp, reason: reasonOf(adv), adventureId: adv._id },
      actor
    );
    line.earnedLevel = result.earned;
    line.sealedLevel = result.level;
    line.canLevelUp = result.earned > result.level;
  } catch (error) {
    const message =
      error instanceof LevelUpError
        ? error.message
        : 'Erro interno ao conceder a XP.';
    if (!(error instanceof LevelUpError)) console.error('Adventure xp:', error);
    line.status = 'failed';
    line.error = message;
    await mark('failed', message);
    return line;
  }
  await markGranted();
  return line;
}

export async function finishAdventure(
  topicId: number,
  actor: IAdventureActor | null,
  input: IFinishInput
): Promise<IFinishSummary> {
  const first = await requireAdventure(topicId);
  requireEditor(actor, first);
  if (!validXp(input.xpAll) || input.xpAll > XP_GRANT_MAX) {
    throw new AdventureError('Informe uma XP válida para todos.');
  }
  const overrides = input.overrides ?? {};
  for (const [id, value] of Object.entries(overrides)) {
    if (!OBJECT_ID.test(id) || !validXp(value) || value > XP_GRANT_MAX) {
      throw new AdventureError('Há uma XP inválida num ajuste individual.');
    }
  }

  // The atomic transition: only the request that flips active -> finished
  // (matching the version it read) goes on to grant. A concurrent edit of the
  // participants changes `updatedAt`, so the read is repeated.
  let claimed: IAdventure | null = null;
  for (let attempt = 0; attempt < 3 && !claimed; attempt += 1) {
    const adv = await requireAdventure(topicId);
    if (adv.status !== 'active') {
      throw new AdventureError('Esta aventura já foi finalizada.', 409);
    }
    if (!adv.participants.length) {
      throw new AdventureError('Adicione ao menos um personagem.', 409);
    }
    const ids = new Set(adv.participants.map((p) => String(p.playerId)));
    if (Object.keys(overrides).some((id) => !ids.has(id))) {
      throw new AdventureError('Ajuste de XP para quem não participa.');
    }
    // TODO(product): reopening and finishing again grants xp AGAIN. Pending
    // the owner's decision; do not change without it.
    const startedAt = new Date();
    const participants = adv.participants.map((p) => ({
      ...p,
      xpAwarded: overrides[String(p.playerId)] ?? input.xpAll,
      xpStatus: 'pending' as const,
      xpPendingSince: startedAt,
    }));
    claimed = await Adventure.findOneAndUpdate(
      { _id: adv._id, status: 'active', updatedAt: adv.updatedAt },
      {
        $set: {
          status: 'finished',
          finishedAt: startedAt,
          finishedByForumUserId: actor!.forumUserId,
          participants,
        },
      },
      { returnDocument: 'after' }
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
  for (const part of claimed.participants) {
    lines.push(
      await grantClaimed(claimed, part.playerId, part.xpAwarded ?? 0, actor!)
    );
  }
  return summarize(topicId, lines);
}

async function summarize(
  topicId: number,
  lines: IFinishLine[]
): Promise<IFinishSummary> {
  return {
    view: await toView(await requireAdventure(topicId), true),
    lines,
    failed: lines.filter((l) => l.status === 'failed').length,
  };
}

export { STALE_PENDING_MS };

/**
 * Resends the participants marked 'failed' and reconciles stale 'pending'
 * ones. A stale pending is only re-granted when the sheet history has no
 * grant event of THIS adventure created since the pending began (the event
 * carries `adventureId`); if it does, the participant is just marked granted.
 */
export async function retryFailedXp(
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
    const stale = isStalePending(part, now);
    if (part.xpStatus !== 'failed' && !stale) continue;
    // Claim: a parallel retry loses here and skips. The match goes in the
    // filter (the timestamps make `modifiedCount` useless). For a stale
    // pending the claim renews `xpPendingSince`, so the other one skips too.
    const res = await Adventure.updateOne(
      {
        _id: adv._id,
        status: 'finished',
        participants: {
          $elemMatch: {
            playerId: part.playerId,
            xpStatus: part.xpStatus,
            ...(stale
              ? part.xpPendingSince
                ? { xpPendingSince: part.xpPendingSince }
                : { xpPendingSince: { $exists: false } }
              : {}),
          },
        },
      },
      {
        $set: {
          'participants.$.xpStatus': 'pending',
          'participants.$.xpPendingSince': new Date(),
        },
      }
    );
    if (res.matchedCount === 0) continue;
    if (stale) {
      const since = part.xpPendingSince ?? adv.finishedAt ?? adv.createdAt;
      const event = await PlayerEventModel.findOne({
        playerId: part.playerId,
        adventureId: adv._id,
        kind: 'grant',
        at: { $gte: new Date(since) },
      })
        .select('amount')
        .lean<{ amount?: number }>();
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
        const sheet = await PlayerModel.findById(part.playerId)
          .select('name')
          .lean<{ name?: string }>();
        lines.push({
          playerId: String(part.playerId),
          name: sheet?.name ?? '',
          xp: event.amount ?? part.xpAwarded ?? 0,
          status: 'granted',
        });
        continue;
      }
    }
    lines.push(
      await grantClaimed(adv, part.playerId, part.xpAwarded ?? 0, actor!)
    );
  }
  return summarize(topicId, lines);
}

// ── Reopen ───────────────────────────────────────────────

/** Admin only. State change only: the XP already given stays. */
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
  const inFlight = adv.participants.filter((p) => p.xpStatus === 'pending');
  if (inFlight.length) {
    throw new AdventureError(
      inFlight.every((p) => isStalePending(p))
        ? 'Não dá para reabrir: há XP a caminho. Use "reenviar XP do grupo" primeiro para conferir e concluir a concessão.'
        : 'Não dá para reabrir: a concessão de XP ainda está em andamento. Aguarde alguns minutos.',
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
        $unset: { finishedAt: '', finishedByForumUserId: '' },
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
