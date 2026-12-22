/**
 * Pure round/alert math for the adventure's forum topic. No I/O, no clock.
 * A "round" opens with each post of the narrator; players "posted" when they
 * have a recognised post after it.
 */

export const normalizeName = (name: string): string =>
  name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

export interface IDirectoryEntry {
  name: string;
  forumUserId: number;
}

export interface IPostAuthor {
  id: number;
  author: string;
}

export function resolveAuthors(
  posts: IPostAuthor[],
  directory: IDirectoryEntry[]
): {
  resolved: { id: number; userId: number }[];
  unknown: string[];
} {
  // name -> user id, or null when two different ids share the name (ambiguous)
  const byName = new Map<string, number | null>();
  for (const entry of directory) {
    const key = normalizeName(entry.name);
    if (!key) continue;
    const known = byName.get(key);
    if (known === undefined) byName.set(key, entry.forumUserId);
    else if (known !== entry.forumUserId) byName.set(key, null);
  }

  const resolved: { id: number; userId: number }[] = [];
  const unknown = new Set<string>();
  for (const post of posts) {
    const userId = byName.get(normalizeName(post.author));
    if (userId == null) unknown.add(post.author);
    else resolved.push({ id: post.id, userId });
  }
  return { resolved, unknown: [...unknown] };
}

export function computeRound(input: {
  posts: { id: number; userId: number | null }[];
  narratorUserId: number;
}): { roundPostId: number | null; postedUserIds: number[] } {
  const { posts, narratorUserId } = input;
  let roundPostId: number | null = null;
  for (const p of posts) {
    if (
      p.userId === narratorUserId &&
      (roundPostId === null || p.id > roundPostId)
    )
      roundPostId = p.id;
  }
  if (roundPostId === null) return { roundPostId: null, postedUserIds: [] };

  const posted = new Set<number>();
  for (const p of posts) {
    if (p.userId != null && p.userId !== narratorUserId && p.id > roundPostId)
      posted.add(p.userId);
  }
  return {
    roundPostId,
    postedUserIds: [...posted].sort((a, b) => a - b),
  };
}

/**
 * Mirrors `loadSheets` (services/adventure.service.ts): a sheet counts when
 * its status is 'approved' or unset (null/undefined).
 */
export function expectedPlayers(input: {
  participants: {
    ownerForumUserId?: number | null;
    status?: string | null;
  }[];
  narratorUserId: number;
}): number[] {
  const ids = new Set<number>();
  for (const p of input.participants) {
    if (p.status != null && p.status !== 'approved') continue;
    if (p.ownerForumUserId == null) continue;
    if (p.ownerForumUserId === input.narratorUserId) continue;
    ids.add(p.ownerForumUserId);
  }
  return [...ids].sort((a, b) => a - b);
}

export interface IPoster {
  userId: number;
  name: string;
  postId: number;
}

const MAX_POSTERS = 20;
const MAX_NAME = 60;

/** Name as read from the post: no control chars, collapsed, capped. */
export const cleanActorName = (name: unknown): string => {
  if (typeof name !== 'string') return '';
  let out = '';
  for (const ch of name) {
    const c = ch.codePointAt(0)!;
    const control = c < 32 || (c >= 127 && c <= 159);
    out += control || ch === '<' || ch === '>' ? ' ' : ch;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
};

/**
 * Latest post of each player in the current round (newest first, max 20).
 * `previous` carries over posters of a round whose narrator post is outside
 * the read window.
 */
export function computePosters(input: {
  posts: { id: number; userId: number | null; author: string }[];
  narratorUserId: number;
  roundPostId: number | null;
  previous?: IPoster[];
}): IPoster[] {
  const { posts, narratorUserId, roundPostId } = input;
  if (roundPostId === null) return [];
  const byUser = new Map<number, IPoster>();
  const put = (p: IPoster) => {
    const known = byUser.get(p.userId);
    if (!known || p.postId > known.postId) byUser.set(p.userId, p);
  };
  for (const p of input.previous ?? []) {
    if (p.postId > roundPostId) put(p);
  }
  for (const p of posts) {
    if (p.userId == null || p.userId === narratorUserId) continue;
    if (p.id <= roundPostId) continue;
    put({ userId: p.userId, name: cleanActorName(p.author), postId: p.id });
  }
  return [...byUser.values()]
    .sort((a, b) => b.postId - a.postId)
    .slice(0, MAX_POSTERS);
}

export type PostAlertKind =
  'lastPlayer' | 'allPosted' | 'playerPosted' | 'narratorPosted';

export interface IPostAlert {
  kind: PostAlertKind;
  /** Who should see the alert. */
  forUserId: number;
  /** Stable: one alert per round and person. */
  key: string;
  /** `playerPosted`: who posted and which post. `narratorPosted`: name only. */
  actorName?: string;
  postId?: number;
}

export function deriveAlerts(input: {
  status: string;
  problem?: 'login' | 'gone' | null;
  roundPostId: number | null;
  postedUserIds: number[];
  expected: number[];
  narratorUserId: number;
  topicId: number;
  posters?: IPoster[];
  /** Narrator's forum name, for the `narratorPosted` alert. */
  narratorName?: string;
}): IPostAlert[] {
  const { status, problem, roundPostId, postedUserIds, expected } = input;
  if (status !== 'active' || problem || roundPostId === null) return [];
  if (!expected.length) return [];

  const posted = new Set(postedUserIds);
  const missing = [...new Set(expected)].filter((id) => !posted.has(id));
  const base = `t${input.topicId}-r${roundPostId}`;
  const out: IPostAlert[] = [];

  // Every narrator post (the one opening the round) tells all the players.
  for (const forUserId of new Set(expected)) {
    if (forUserId === input.narratorUserId) continue;
    out.push({
      kind: 'narratorPosted',
      forUserId,
      key: `${base}-narrator`,
      actorName: cleanActorName(input.narratorName),
      postId: roundPostId,
    });
  }

  if (missing.length === 1) {
    out.push({
      kind: 'lastPlayer',
      forUserId: missing[0],
      key: `${base}-last-${missing[0]}`,
    });
  } else if (missing.length === 0) {
    out.push({
      kind: 'allPosted',
      forUserId: input.narratorUserId,
      key: `${base}-all`,
    });
  }

  // Everyone but the author hears about each player's latest post.
  const recipients = [...new Set([...expected, input.narratorUserId])];
  const players = new Set(expected);
  const seen = new Set<number>();
  const posters = [...(input.posters ?? [])].sort(
    (a, b) => b.postId - a.postId
  );
  for (const poster of posters) {
    if (!players.has(poster.userId) || seen.has(poster.userId)) continue;
    if (poster.postId <= roundPostId) continue;
    seen.add(poster.userId);
    for (const forUserId of recipients) {
      if (forUserId === poster.userId) continue;
      out.push({
        kind: 'playerPosted',
        forUserId,
        key: `${base}-p${poster.postId}`,
        actorName: poster.name,
        postId: poster.postId,
      });
    }
  }
  return out;
}
