// Pure rules of the adventure feature (no database, no network).

import { canNarrate, parseRole } from './roles';
import { cleanForumTitle } from './forumRss';

/** Forum topic id: positive integer, up to 9 digits. Otherwise null. */
export function parseTopicId(raw: unknown): number | null {
  const text = typeof raw === 'number' ? String(raw) : raw;
  if (typeof text !== 'string' || !/^[1-9]\d{0,8}$/.test(text)) return null;
  return Number(text);
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED[name.toLowerCase()] ?? whole;
      try {
        return String.fromCodePoint(
          dec ? Number(dec) : parseInt(hex as string, 16)
        );
      } catch {
        return '';
      }
    }
  );
}

/** Topic title from the page HTML: before the "|" site suffix, entities decoded, "[Aventura]" prefix removed. */
export function extractTopicTitle(html: string): string | null {
  const raw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (!raw) return null;
  const text = decodeEntities(raw.split('|')[0])
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return cleanForumTitle(text).slice(0, 200) || null;
}

/** Title shown/used as the XP reason. */
export const adventureLabel = (topicId: number, title?: string | null) =>
  title ? title : `tópico #${topicId}`;

export interface IAdventureWho {
  role?: string | null;
  forumUserId: number;
}

const isAdmin = (role?: string | null) => parseRole(role) === 'admin';

/** Creating an adventure: admin or narrator. */
export const canCreateAdventure = (who: IAdventureWho | null) =>
  !!who && canNarrate(who.role);

/** Editing/finishing: the adventure's own narrator (still a narrator) or any admin. */
export const canEditAdventure = (
  who: IAdventureWho | null,
  adventure: { narratorForumUserId: number } | null
) =>
  !!who &&
  !!adventure &&
  canNarrate(who.role) &&
  (isAdmin(who.role) || adventure.narratorForumUserId === who.forumUserId);

/** Reopening a finished adventure: admin only. */
export const canReopenAdventure = (who: IAdventureWho | null) =>
  !!who && isAdmin(who.role);

export const XP_MAX = Number.MAX_SAFE_INTEGER;

/** Sane XP: finite integer >= 0 within the safe range. */
export const validXp = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= XP_MAX;

const OBJECT_ID_KEY = /^[0-9a-f]{24}$/i;

/**
 * Per-character xp overrides from a request body. Null when any key is not a
 * sheet id (24 hex), so `__proto__` and friends are refused, not dropped.
 * Non-numbers stay NaN so the service refuses them.
 */
export function parseOverrides(raw: unknown): Record<string, number> | null {
  const out: Record<string, number> = Object.create(null);
  if (raw === undefined || raw === null) return out;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!OBJECT_ID_KEY.test(key)) return null;
    const value = (raw as Record<string, unknown>)[key];
    out[key] = typeof value === 'number' ? value : Number.NaN;
  }
  return out;
}

/** A 'pending' older than this is a grant whose process died midway. */
export const STALE_PENDING_MS = 5 * 60 * 1000;

export const isStalePending = (
  part: { xpStatus?: string; xpPendingSince?: Date | string },
  now = Date.now()
) =>
  part.xpStatus === 'pending' &&
  (!part.xpPendingSince ||
    now - new Date(part.xpPendingSince).getTime() > STALE_PENDING_MS);

export const isStalePendingLoot = (
  part: { lootStatus?: string; lootPendingSince?: Date | string },
  now = Date.now()
) =>
  part.lootStatus === 'pending' &&
  (!part.lootPendingSince ||
    now - new Date(part.lootPendingSince).getTime() > STALE_PENDING_MS);

/**
 * Topic id from a number, a numeric string or a URL of the SAME origin as
 * `forumBase` (path `/t<id>[p<n>][-slug]`; query and hash are ignored).
 */
export function parseTopicRef(raw: unknown, forumBase: string): number | null {
  if (typeof raw === 'number') return parseTopicId(raw);
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  const direct = parseTopicId(text);
  if (direct !== null) return direct;
  try {
    const url = new URL(text);
    if (url.origin !== new URL(forumBase).origin) return null;
    const match = /^\/t(\d{1,9})(?:p\d+)?(?:-.*)?$/.exec(url.pathname);
    return match ? parseTopicId(match[1]) : null;
  } catch {
    return null;
  }
}

/** Clean title, or null to remove it (empty or not a string). */
export function sanitizeAdventureTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return cleanForumTitle(text).slice(0, 200).trim() || null;
}

/** Why an adventure cannot be deleted now (pt-BR), or null when it can. */
export function deleteBlocker(adv: {
  participants: {
    xpStatus?: string;
    xpPendingSince?: Date;
    lootStatus?: string;
    lootPendingSince?: Date;
  }[];
}): string | null {
  const now = Date.now();
  const pending = adv.participants.flatMap((p) => [
    ...(p.xpStatus === 'pending' ? [isStalePending(p, now)] : []),
    ...(p.lootStatus === 'pending' ? [isStalePendingLoot(p, now)] : []),
  ]);
  if (pending.length === 0) return null;
  if (pending.every(Boolean))
    return 'Há entregas (XP, itens ou gil) de uma concessão interrompida. Use "Reenviar entregas do grupo" antes de excluir a aventura.';
  return 'A entrega desta aventura (XP, itens e gil) está em andamento. Aguarde terminar para excluir.';
}

export type AdventureListStatus = 'active' | 'finished' | 'all';
export type AdventureListXp = 'failed' | 'pending' | 'any' | 'none';
export type AdventureListSortKey =
  'created' | 'updated' | 'finished' | 'topic' | 'title' | 'attention';

export interface IAdventureListInput {
  q?: unknown;
  status?: unknown;
  narrator?: unknown;
  xp?: unknown;
  /** One of AdventureListSortKey, optionally prefixed with '-' for descending. */
  sort?: unknown;
  page?: unknown;
  limit?: unknown;
  playerIds?: unknown;
}

export interface IAdventureListQuery {
  filter: Record<string, unknown>;
  sort: Record<string, 1 | -1>;
  skip: number;
  limit: number;
  /**
   * Set for the 'attention' sort: the order depends on the participants' XP
   * state, so it is applied by `compareByAttention`, not by `sort` (which
   * then only breaks ties: newest first).
   */
  attention?: true;
}

export const ADVENTURE_LIST_DEFAULT_LIMIT = 50;
export const ADVENTURE_LIST_MAX_LIMIT = 100;

const SORT_FIELDS: Record<
  Exclude<AdventureListSortKey, 'attention'>,
  string
> = {
  created: 'createdAt',
  updated: 'updatedAt',
  finished: 'finishedAt',
  topic: 'forumTopicId',
  title: 'topicTitle',
};

/** What needs a human first: undelivered payouts, payouts on their way, running, the rest. */
export function adventureAttentionRank(adv: {
  status: string;
  participants: { xpStatus?: string; lootStatus?: string }[];
}): 0 | 1 | 2 | 3 {
  const has = (state: string) =>
    adv.participants.some(
      (p) => p.xpStatus === state || p.lootStatus === state
    );
  if (has('failed')) return 0;
  if (has('pending')) return 1;
  return adv.status === 'active' ? 2 : 3;
}

/** Order of the 'attention' sort: rank, newest first, then `_id` (stable pages). */
export function compareByAttention(
  a: {
    _id?: unknown;
    status: string;
    participants: { xpStatus?: string; lootStatus?: string }[];
    createdAt: Date | string;
  },
  b: {
    _id?: unknown;
    status: string;
    participants: { xpStatus?: string; lootStatus?: string }[];
    createdAt: Date | string;
  }
): number {
  const idA = String(a._id ?? '');
  const idB = String(b._id ?? '');
  return (
    adventureAttentionRank(a) - adventureAttentionRank(b) ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
    (idA < idB ? 1 : idA > idB ? -1 : 0)
  );
}

export const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const positiveInt = (value: unknown): number | null => {
  const n =
    typeof value === 'string' && /^\d{1,15}$/.test(value.trim())
      ? Number(value)
      : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 ? n : null;
};

/** Builds a safe Mongo filter/sort/page from untrusted list input. Never throws. */
export function buildAdventureListQuery(
  input: IAdventureListInput
): IAdventureListQuery {
  const safe = input && typeof input === 'object' ? input : {};
  const and: Record<string, unknown>[] = [];

  if (safe.status === 'active' || safe.status === 'finished')
    and.push({ status: safe.status });

  const narrator = positiveInt(safe.narrator);
  if (narrator !== null) and.push({ narratorForumUserId: narrator });

  if (safe.xp === 'failed' || safe.xp === 'pending')
    and.push({
      $or: [
        { 'participants.xpStatus': safe.xp },
        { 'participants.lootStatus': safe.xp },
      ],
    });
  else if (safe.xp === 'any')
    and.push({
      $or: [
        { 'participants.xpStatus': { $in: ['failed', 'pending'] } },
        { 'participants.lootStatus': { $in: ['failed', 'pending'] } },
      ],
    });
  else if (safe.xp === 'none') and.push({ participants: { $size: 0 } });

  if (typeof safe.q === 'string' && safe.q.trim()) {
    const q = safe.q.trim().slice(0, 200);
    const topic = /^\d{1,15}$/.test(q) ? positiveInt(q) : null;
    if (topic !== null) and.push({ forumTopicId: topic });
    else {
      const regex = new RegExp(escapeRegex(q), 'i');
      const or: Record<string, unknown>[] = [
        { topicTitle: regex },
        { narratorUsername: regex },
      ];
      const ids = Array.isArray(safe.playerIds)
        ? safe.playerIds.filter((id): id is string => typeof id === 'string')
        : [];
      if (ids.length) or.push({ 'participants.playerId': { $in: ids } });
      and.push({ $or: or });
    }
  }

  const rawSort = typeof safe.sort === 'string' ? safe.sort : '-created';
  const desc = rawSort.startsWith('-');
  const key = desc ? rawSort.slice(1) : rawSort;
  const attention = rawSort === 'attention';
  const [field, dir]: [string, 1 | -1] =
    !attention && Object.hasOwn(SORT_FIELDS, key)
      ? [SORT_FIELDS[key as keyof typeof SORT_FIELDS], desc ? -1 : 1]
      : ['createdAt', -1];

  const limit = Math.min(
    positiveInt(safe.limit) ?? ADVENTURE_LIST_DEFAULT_LIMIT,
    ADVENTURE_LIST_MAX_LIMIT
  );
  const page = Math.min(positiveInt(safe.page) ?? 1, 1_000_000);

  return {
    filter: and.length ? { $and: and } : {},
    sort: field === '_id' ? { _id: dir } : { [field]: dir, _id: dir },
    skip: (page - 1) * limit,
    limit,
    ...(attention ? { attention: true as const } : {}),
  };
}
