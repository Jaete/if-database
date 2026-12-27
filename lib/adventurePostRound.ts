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

/**
 * What identifies one writing of a post: the forum reuses the id of a deleted
 * newest post, so only the date tells the repost apart.
 */
export interface IPostStamp {
  postId: number;
  /** "HH:MM", the part that survives "Hoje às" turning into a date. */
  time: string;
  /** "d/m/yyyy", absent while the forum renders a relative day. */
  date?: string;
  /** How many times the id was reused. */
  rev?: number;
  /** Earlier times of the id: a stale copy of the page is not a repost. */
  old?: string[];
}

const MAX_STAMPS = 40;
const MAX_OLD_TIMES = 5;

export function parsePostDate(
  text: string | undefined
): { time: string; date?: string } | null {
  const clock = /(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(text ?? '');
  if (!clock) return null;
  const date = /(?:^|\s)(\d{1,2}\/\d{1,2}\/\d{4})/.exec(text!);
  return {
    time: `${clock[1].padStart(2, '0')}:${clock[2]}`,
    ...(date ? { date: date[1] } : {}),
  };
}

/**
 * Stamps of the posts read, over the known ones. Ids missing from this read are
 * kept: a deleted post may come back under the same id later.
 */
export function mergeStamps(
  previous: IPostStamp[],
  posts: { id: number; date?: string }[]
): IPostStamp[] {
  const byId = new Map(previous.map((s) => [s.postId, s]));
  for (const post of posts) {
    const read = parsePostDate(post.date);
    if (!read) continue;
    const known = byId.get(post.id);
    if (!known) {
      byId.set(post.id, { postId: post.id, ...read });
      continue;
    }
    const otherTime = known.time !== read.time;
    const otherDay = !!known.date && !!read.date && known.date !== read.date;
    if (!otherTime && !otherDay) {
      if (read.date) byId.set(post.id, { ...known, date: read.date });
      continue;
    }
    if (otherTime && known.old?.includes(read.time)) continue;
    byId.set(post.id, {
      postId: post.id,
      ...read,
      rev: (known.rev ?? 0) + 1,
      old: [...(known.old ?? []), known.time].slice(-MAX_OLD_TIMES),
    });
  }
  return [...byId.values()]
    .sort((a, b) => b.postId - a.postId)
    .slice(0, MAX_STAMPS);
}

export type PostAlertKind =
  | 'lastPlayer'
  | 'allPosted'
  | 'playerPosted'
  | 'narratorPosted';

export interface IPostAlert {
  kind: PostAlertKind;
  /** Who should see the alert. */
  forUserId: number;
  /** Stable: one alert per round and person. */
  key: string;
  /** `playerPosted`: who posted and which post. `narratorPosted`: name only. */
  actorName?: string;
  postId?: number;
  /** The post reuses the id of a deleted one. */
  reposted?: boolean;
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
  stamps?: IPostStamp[];
}): IPostAlert[] {
  const { status, problem, roundPostId, postedUserIds, expected } = input;
  if (status !== 'active' || problem || roundPostId === null) return [];
  if (!expected.length) return [];

  const posted = new Set(postedUserIds);
  const missing = [...new Set(expected)].filter((id) => !posted.has(id));
  const revs = new Map((input.stamps ?? []).map((s) => [s.postId, s.rev ?? 0]));
  // A repost must not share the key of the post it replaced.
  const suffix = (postId: number) => {
    const rev = revs.get(postId);
    return rev ? `.${rev}` : '';
  };
  const reposted = (postId: number) =>
    revs.get(postId) ? { reposted: true } : {};
  const base = `t${input.topicId}-r${roundPostId}${suffix(roundPostId)}`;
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
      ...reposted(roundPostId),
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
        key: `${base}-p${poster.postId}${suffix(poster.postId)}`,
        actorName: poster.name,
        postId: poster.postId,
        ...reposted(poster.postId),
      });
    }
  }
  return out;
}
