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

export type PostAlertKind = 'lastPlayer' | 'allPosted';

export interface IPostAlert {
  kind: PostAlertKind;
  /** Who should see the alert. */
  forUserId: number;
  /** Stable: one alert per round and person. */
  key: string;
}

export function deriveAlerts(input: {
  status: string;
  problem?: 'login' | 'gone' | null;
  roundPostId: number | null;
  postedUserIds: number[];
  expected: number[];
  narratorUserId: number;
  topicId: number;
}): IPostAlert[] {
  const { status, problem, roundPostId, postedUserIds, expected } = input;
  if (status !== 'active' || problem || roundPostId === null) return [];
  if (!expected.length) return [];

  const posted = new Set(postedUserIds);
  const missing = [...new Set(expected)].filter((id) => !posted.has(id));
  const base = `t${input.topicId}-r${roundPostId}`;

  if (missing.length === 1) {
    return [
      {
        kind: 'lastPlayer',
        forUserId: missing[0],
        key: `${base}-last-${missing[0]}`,
      },
    ];
  }
  if (missing.length === 0) {
    return [
      {
        kind: 'allPosted',
        forUserId: input.narratorUserId,
        key: `${base}-all`,
      },
    ];
  }
  return [];
}
