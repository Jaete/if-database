import type { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import PlayerModel from '../db/players/players';
import UserModel from '../db/users/users';
import type { IAdventurePostWatch } from '../db/adventures/adventure';
import {
  computePosters,
  cleanActorName,
  computeRound,
  expectedPlayers,
  mergeStamps,
  normalizeName,
  resolveAuthors,
  type IDirectoryEntry,
} from '../lib/adventurePostRound';
import {
  createPostWatchScheduler,
  type IPostWatchScheduler,
} from '../lib/postWatchScheduler';
import { watcherSheets } from './adventureAlerts.service';
import { connectDB } from '../lib/db';
import { readForumProfile } from './forumAuth.service';
import {
  readTopicTail,
  type TopicTailResult,
} from './forumTopicReader.service';

const PROFILE_TIMEOUT_MS = 3000;

export interface IPostWatchParticipant {
  ownerForumUserId?: number | null;
  ownerUsername?: string | null;
  status?: string | null;
}

export interface IPostWatchContext {
  adventureId: Types.ObjectId | string;
  narratorForumUserId: number;
  narratorUsername: string;
  postWatch?: IAdventurePostWatch | null;
  participants: IPostWatchParticipant[];
  /** username by forum user id, from the `users` collection. */
  userNames: { forumUserId: number; username: string }[];
}

export interface IPostWatchDeps {
  reader?: typeof readTopicTail;
  now?: () => Date;
  loadContext?: (topicId: number) => Promise<IPostWatchContext | null>;
  /** Forum profile fallback for a user id missing a name. */
  readProfile?: (userId: number) => Promise<{ username: string } | null>;
  /** Writes the cache; must NOT touch `updatedAt`. */
  save?: (ctx: IPostWatchContext, value: IAdventurePostWatch) => Promise<void>;
}

export type RefreshResult =
  | 'updated'
  | 'unchanged'
  | 'no-adventure'
  | 'transient';

export async function loadPostWatchContext(
  topicId: number
): Promise<IPostWatchContext | null> {
  const adv = await Adventure.findOne({
    forumTopicId: topicId,
    status: 'active',
  })
    .select(
      'narratorForumUserId narratorUsername participants.playerId watchers postWatch'
    )
    .lean();
  if (!adv) return null;
  const sheets = adv.participants.length
    ? await PlayerModel.find({
        _id: { $in: adv.participants.map((p) => p.playerId) },
      })
        .select('ownerForumUserId ownerUsername status')
        .lean<IPostWatchParticipant[]>()
    : [];
  sheets.push(...watcherSheets(adv.watchers));
  const ids = [
    ...new Set(
      sheets
        .map((s) => s.ownerForumUserId)
        .filter((id): id is number => typeof id === 'number')
    ),
  ];
  const users = ids.length
    ? await UserModel.find({ forumUserId: { $in: ids } })
        .select('forumUserId username')
        .lean<{ forumUserId: number; username: string }[]>()
    : [];
  return {
    adventureId: adv._id,
    narratorForumUserId: adv.narratorForumUserId,
    narratorUsername: adv.narratorUsername,
    postWatch: adv.postWatch ?? null,
    participants: sheets,
    userNames: users.map((u) => ({
      forumUserId: u.forumUserId,
      username: u.username,
    })),
  };
}

export async function savePostWatch(
  ctx: IPostWatchContext,
  value: IAdventurePostWatch
): Promise<void> {
  // `timestamps: false`: updatedAt guards the finish and the ledger seal, and
  // the change stream must still fire (any write does).
  await Adventure.updateOne(
    {
      _id: ctx.adventureId,
      status: 'active',
      narratorForumUserId: ctx.narratorForumUserId,
    },
    { $set: { postWatch: value } },
    { timestamps: false }
  );
}

export async function hasActiveAdventure(topicId: number): Promise<boolean> {
  return !!(await Adventure.exists({
    forumTopicId: topicId,
    status: 'active',
  }));
}

const sameList = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const samePosters = (
  a: NonNullable<IAdventurePostWatch['posters']>,
  b: NonNullable<IAdventurePostWatch['posters']>
) =>
  a.length === b.length &&
  a.every(
    (v, i) =>
      v.userId === b[i].userId &&
      v.postId === b[i].postId &&
      v.name === b[i].name
  );

// The date is left out: "Hoje" turning into a date is not news.
const sameStamps = (
  a: NonNullable<IAdventurePostWatch['stamps']>,
  b: NonNullable<IAdventurePostWatch['stamps']>
) =>
  a.length === b.length &&
  a.every(
    (v, i) =>
      v.postId === b[i].postId &&
      v.time === b[i].time &&
      (v.rev ?? 0) === (b[i].rev ?? 0)
  );

const sameWatch = (a: IAdventurePostWatch, b: IAdventurePostWatch) =>
  a.lastPostId === b.lastPostId &&
  a.postCount === b.postCount &&
  a.pageSize === b.pageSize &&
  (a.slug ?? null) === (b.slug ?? null) &&
  a.roundPostId === b.roundPostId &&
  (a.problem ?? null) === (b.problem ?? null) &&
  (a.lastAuthor ?? '') === (b.lastAuthor ?? '') &&
  sameStamps(a.stamps ?? [], b.stamps ?? []) &&
  sameList(a.postedUserIds, b.postedUserIds) &&
  samePosters(a.posters ?? [], b.posters ?? []);

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function refreshPostWatch(
  topicId: number,
  deps: IPostWatchDeps = {}
): Promise<RefreshResult> {
  const reader = deps.reader ?? readTopicTail;
  const now = deps.now ?? (() => new Date());
  const loadContext = deps.loadContext ?? loadPostWatchContext;
  const readProfile =
    deps.readProfile ??
    (async (id: number) => {
      const profile = await readForumProfile(id);
      return profile ? { username: profile.username } : null;
    });
  const save = deps.save ?? savePostWatch;

  const ctx = await loadContext(topicId);
  if (!ctx) return 'no-adventure';
  const prev = ctx.postWatch ?? null;

  const expected = expectedPlayers({
    participants: ctx.participants,
    narratorUserId: ctx.narratorForumUserId,
  });

  const directory: IDirectoryEntry[] = [
    { name: ctx.narratorUsername, forumUserId: ctx.narratorForumUserId },
  ];
  const named = new Set<number>();
  for (const p of ctx.participants) {
    if (
      p.ownerForumUserId != null &&
      p.ownerUsername &&
      expected.includes(p.ownerForumUserId)
    ) {
      directory.push({
        name: p.ownerUsername,
        forumUserId: p.ownerForumUserId,
      });
      named.add(p.ownerForumUserId);
    }
  }
  for (const u of ctx.userNames) {
    if (!expected.includes(u.forumUserId)) continue;
    directory.push({ name: u.username, forumUserId: u.forumUserId });
    named.add(u.forumUserId);
  }
  const missing = expected.filter((id) => !named.has(id));
  if (missing.length) {
    const profiles = await Promise.all(
      missing.map((id) => withTimeout(readProfile(id), PROFILE_TIMEOUT_MS))
    );
    profiles.forEach((profile, i) => {
      if (profile?.username) {
        directory.push({ name: profile.username, forumUserId: missing[i] });
      }
    });
  }

  const read: TopicTailResult = await reader({
    topicId,
    narratorName: normalizeName(ctx.narratorUsername),
    hint: prev
      ? {
          postCount: prev.postCount,
          pageSize: prev.pageSize,
          ...(prev.slug ? { slug: prev.slug } : {}),
        }
      : undefined,
  }).catch((): TopicTailResult => ({ ok: false, problem: 'transient' }));

  let next: IAdventurePostWatch;
  if (!read.ok) {
    if (read.problem === 'transient') return 'transient';
    if (prev?.problem === read.problem) return 'unchanged';
    next = {
      lastPostId: prev?.lastPostId ?? 0,
      postCount: prev?.postCount ?? 0,
      pageSize: prev?.pageSize ?? 25,
      ...(prev?.slug ? { slug: prev.slug } : {}),
      roundPostId: prev?.roundPostId ?? null,
      postedUserIds: prev?.postedUserIds ?? [],
      posters: prev?.posters ?? [],
      ...(prev?.lastAuthor ? { lastAuthor: prev.lastAuthor } : {}),
      stamps: prev?.stamps ?? [],
      readAt: now(),
      problem: read.problem,
    };
  } else {
    const { resolved } = resolveAuthors(
      read.posts.map((p) => ({ id: p.id, author: p.author })),
      directory
    );
    let { roundPostId, postedUserIds } = computeRound({
      posts: resolved,
      narratorUserId: ctx.narratorForumUserId,
    });
    const authorOf = new Map(read.posts.map((p) => [p.id, p.author]));
    const withNames = resolved.map((r) => ({
      ...r,
      author: authorOf.get(r.id) ?? '',
    }));
    const firstId = read.posts.length ? read.posts[0].id : null;
    if (
      roundPostId === null &&
      prev?.roundPostId != null &&
      firstId !== null &&
      firstId > prev.roundPostId
    ) {
      // The window starts after the known round and holds no narrator post:
      // the round is still the one we knew; add whoever posted in the window.
      const posted = new Set(prev.postedUserIds);
      for (const r of resolved) {
        if (r.userId !== ctx.narratorForumUserId) posted.add(r.userId);
      }
      roundPostId = prev.roundPostId;
      postedUserIds = [...posted].sort((a, b) => a - b);
    }
    const carried =
      roundPostId !== null && roundPostId === prev?.roundPostId
        ? prev.posters
        : undefined;
    const posters = computePosters({
      posts: withNames,
      narratorUserId: ctx.narratorForumUserId,
      roundPostId,
      previous: carried,
    });
    // The reader sorts by id.
    const lastAuthor = cleanActorName(read.posts.at(-1)?.author);
    next = {
      ...(lastAuthor ? { lastAuthor } : {}),
      stamps: mergeStamps(prev?.stamps ?? [], read.posts),
      lastPostId: read.posts.reduce((m, p) => Math.max(m, p.id), 0),
      postCount: read.postCount,
      pageSize: read.pageSize,
      ...(read.slug ? { slug: read.slug } : {}),
      roundPostId,
      postedUserIds,
      posters,
      readAt: now(),
    };
  }

  if (prev && sameWatch(prev, next)) return 'unchanged';
  await save(ctx, next);
  return 'updated';
}

// ── Scheduler singleton (survives dev HMR) ───────────────

const SCHEDULER_KEY = Symbol.for('if-database.postWatchScheduler');
type GlobalWithScheduler = typeof globalThis & {
  [SCHEDULER_KEY]?: IPostWatchScheduler;
};

export function getPostWatchScheduler(): IPostWatchScheduler {
  const g = globalThis as GlobalWithScheduler;
  if (!g[SCHEDULER_KEY]) {
    g[SCHEDULER_KEY] = createPostWatchScheduler({
      run: async (topicId) => {
        try {
          await connectDB();
          const result = await refreshPostWatch(topicId);
          if (result === 'transient') return 'retry';
          return result === 'unchanged' ? 'unchanged' : 'done';
        } catch (error) {
          console.error('Post watch error:', error);
          return 'retry';
        }
      },
    });
  }
  return g[SCHEDULER_KEY]!;
}
