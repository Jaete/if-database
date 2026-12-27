/**
 * Post watch: refresh logic with a fake reader/loader, the in-memory scheduler
 * with fake time, the poke route and (ALLOW_DB_TESTS=1 only) the real write.
 * DB data: topics 990000000+, `zz-adv-test-*`, all removed.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createPostWatchScheduler } from '../lib/postWatchScheduler';
import {
  refreshPostWatch,
  type IPostWatchContext,
  type IPostWatchDeps,
} from '../services/adventurePostWatch.service';
import type { IAdventurePostWatch } from '../db/adventures/adventure';
import type { TopicTailResult } from '../services/forumTopicReader.service';

let failed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};
const tick = () => new Promise((r) => setImmediate(r));

const NAR = 1;
const P1 = 2;
const P2 = 3;
const ctxOf = (postWatch?: IAdventurePostWatch): IPostWatchContext => ({
  adventureId: 'adv',
  narratorForumUserId: NAR,
  narratorUsername: 'Narr',
  postWatch,
  participants: [
    { ownerForumUserId: P1, ownerUsername: 'Um', status: 'approved' },
    { ownerForumUserId: P2, ownerUsername: 'Dois', status: null },
    { ownerForumUserId: P2, ownerUsername: 'Dois', status: 'approved' },
    { ownerForumUserId: 9, ownerUsername: 'Pendente', status: 'pending' },
    { ownerForumUserId: NAR, ownerUsername: 'Narr', status: 'approved' },
  ],
  userNames: [],
});
const ok = (
  posts: [number, string][],
  extra: Partial<Extract<TopicTailResult, { ok: true }>> = {}
): TopicTailResult => ({
  ok: true,
  posts: posts.map(([id, author]) => ({ id, author })),
  postCount: posts.length,
  pageSize: 25,
  foundNarrator: true,
  ...extra,
});

interface IHarness {
  deps: IPostWatchDeps;
  saved: IAdventurePostWatch[];
  hints: unknown[];
  ctx: IPostWatchContext;
}
const harness = (
  reads: TopicTailResult[],
  ctx: IPostWatchContext = ctxOf()
): IHarness => {
  const h: IHarness = { saved: [], hints: [], ctx, deps: {} };
  let i = 0;
  h.deps = {
    now: () => new Date('2026-12-22T10:00:00Z'),
    loadContext: async () => h.ctx,
    readProfile: async () => null,
    reader: async (args) => {
      h.hints.push(args.hint);
      return reads[Math.min(i++, reads.length - 1)];
    },
    save: async (_c, value) => {
      h.saved.push(value);
      h.ctx = { ...h.ctx, postWatch: value };
    },
  };
  return h;
};

async function main() {
  console.log('refreshPostWatch');
  await test('computes round and writes; second identical read does not', async () => {
    const h = harness([
      ok([
        [10, 'Narr'],
        [11, 'um'],
        [12, 'Outro'],
      ]),
    ]);
    assert.equal(await refreshPostWatch(5, h.deps), 'updated');
    assert.equal(h.saved.length, 1);
    assert.equal(h.saved[0].roundPostId, 10);
    assert.deepEqual(h.saved[0].postedUserIds, [P1]);
    assert.equal(h.saved[0].lastPostId, 12);
    assert.equal(await refreshPostWatch(5, h.deps), 'unchanged');
    assert.equal(h.saved.length, 1);
    // hints from the previous state reach the reader
    assert.deepEqual(h.hints[1], { postCount: 3, pageSize: 25 });
  });
  await test('narrator post restarts the round', async () => {
    const h = harness([
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Dois'],
      ]),
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Dois'],
        [13, 'Narr'],
      ]),
    ]);
    await refreshPostWatch(5, h.deps);
    assert.deepEqual(h.saved[0].postedUserIds, [P1, P2]);
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[1].roundPostId, 13);
    assert.deepEqual(h.saved[1].postedUserIds, []);
  });
  await test('every narrator post moves roundPostId (narratorPosted key)', async () => {
    const h = harness([
      ok([
        [10, 'Narr'],
        [11, 'Um'],
      ]),
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Narr'],
      ]),
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Narr'],
        [13, 'Narr'],
      ]),
    ]);
    for (const expected of [10, 12, 13]) {
      await refreshPostWatch(5, h.deps);
      assert.equal(h.saved[h.saved.length - 1].roundPostId, expected);
    }
  });
  await test('window without narrator keeps the known round', async () => {
    const prev: IAdventurePostWatch = {
      lastPostId: 12,
      postCount: 12,
      pageSize: 25,
      roundPostId: 10,
      postedUserIds: [P1],
      readAt: new Date(0),
    };
    const h = harness(
      [ok([[20, 'Dois']], { foundNarrator: false, postCount: 30 })],
      ctxOf(prev)
    );
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[0].roundPostId, 10);
    assert.deepEqual(h.saved[0].postedUserIds, [P1, P2]);
  });
  await test('posters: latest post per player, narrator restarts them', async () => {
    const h = harness([
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Dois'],
        [13, 'um'],
        [14, 'Estranho'],
      ]),
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Dois'],
        [13, 'um'],
        [14, 'Estranho'],
        [15, 'Dois'],
      ]),
      ok([
        [10, 'Narr'],
        [11, 'Um'],
        [12, 'Dois'],
        [13, 'um'],
        [14, 'Estranho'],
        [15, 'Dois'],
        [16, 'Narr'],
      ]),
    ]);
    await refreshPostWatch(5, h.deps);
    assert.deepEqual(h.saved[0].posters, [
      { userId: P1, name: 'um', postId: 13 },
      { userId: P2, name: 'Dois', postId: 12 },
    ]);
    // a new post of the same author replaces the old one and is written
    assert.equal(await refreshPostWatch(5, h.deps), 'updated');
    assert.deepEqual(h.saved[1].posters, [
      { userId: P2, name: 'Dois', postId: 15 },
      { userId: P1, name: 'um', postId: 13 },
    ]);
    await refreshPostWatch(5, h.deps);
    assert.deepEqual(h.saved[2].posters, []);
  });
  await test('posters: window without narrator keeps the previous ones', async () => {
    const prev: IAdventurePostWatch = {
      lastPostId: 12,
      postCount: 12,
      pageSize: 25,
      roundPostId: 10,
      postedUserIds: [P1],
      posters: [{ userId: P1, name: 'Um', postId: 11 }],
      readAt: new Date(0),
    };
    const h = harness(
      [ok([[20, 'Dois']], { foundNarrator: false, postCount: 30 })],
      ctxOf(prev)
    );
    await refreshPostWatch(5, h.deps);
    assert.deepEqual(h.saved[0].posters, [
      { userId: P2, name: 'Dois', postId: 20 },
      { userId: P1, name: 'Um', postId: 11 },
    ]);
  });
  await test('posters: no narrator post known means no posters', async () => {
    const h = harness([ok([[11, 'Um']], { foundNarrator: false })]);
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[0].roundPostId, null);
    assert.deepEqual(h.saved[0].posters, []);
  });
  await test('transient failure keeps state and writes nothing', async () => {
    const h = harness([{ ok: false, problem: 'transient' }]);
    assert.equal(await refreshPostWatch(5, h.deps), 'transient');
    assert.equal(h.saved.length, 0);
    const thrower = harness([]);
    thrower.deps.reader = async () => {
      throw new Error('boom');
    };
    assert.equal(await refreshPostWatch(5, thrower.deps), 'transient');
  });
  await test('login/gone write problem once, success clears it', async () => {
    const h = harness([
      ok([
        [10, 'Narr'],
        [11, 'Um'],
      ]),
      { ok: false, problem: 'login' },
      { ok: false, problem: 'login' },
      { ok: false, problem: 'gone' },
      ok([
        [10, 'Narr'],
        [11, 'Um'],
      ]),
    ]);
    await refreshPostWatch(5, h.deps);
    assert.equal(await refreshPostWatch(5, h.deps), 'updated');
    assert.equal(h.saved[1].problem, 'login');
    assert.equal(h.saved[1].roundPostId, 10);
    assert.equal(await refreshPostWatch(5, h.deps), 'unchanged');
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[2].problem, 'gone');
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[3].problem, undefined);
  });
  await test('repost under the same id counts; date format change does not', async () => {
    const read = (date: string, author = 'Narr') =>
      ok([], { posts: [{ id: 10, author, date }], postCount: 1 });
    const h = harness(
      [
        read('Hoje às 10:35'),
        read('Ontem às 10:35'),
        read('27/12/2026, 10:35'),
        read('Hoje às 11:00'),
      ],
      // Stored before stamps existed.
      ctxOf({
        lastPostId: 10,
        postCount: 1,
        pageSize: 25,
        roundPostId: 10,
        postedUserIds: [],
        posters: [],
        readAt: new Date(),
      })
    );
    await refreshPostWatch(5, h.deps);
    assert.equal(h.saved[0].stamps?.[0].rev, undefined);
    assert.equal(h.saved[0].lastAuthor, 'Narr');
    assert.equal(await refreshPostWatch(5, h.deps), 'unchanged');
    assert.equal(await refreshPostWatch(5, h.deps), 'unchanged');
    assert.equal(await refreshPostWatch(5, h.deps), 'updated');
    assert.equal(h.saved[1].stamps?.[0].rev, 1);
    assert.equal(h.saved[1].lastPostId, 10);
  });
  await test('no adventure', async () => {
    const h = harness([]);
    h.deps.loadContext = async () => null;
    assert.equal(await refreshPostWatch(5, h.deps), 'no-adventure');
  });
  await test('profile fallback names a missing owner', async () => {
    const ctx = ctxOf();
    ctx.participants = [{ ownerForumUserId: P1, status: 'approved' }];
    const h = harness(
      [
        ok([
          [10, 'Narr'],
          [11, 'Fulano'],
        ]),
      ],
      ctx
    );
    h.deps.readProfile = async (id) =>
      id === P1 ? { username: 'Fulano' } : null;
    await refreshPostWatch(5, h.deps);
    assert.deepEqual(h.saved[0].postedUserIds, [P1]);
    // a slow profile is abandoned (short timeout), not awaited forever
    const slow = harness(
      [
        ok([
          [10, 'Narr'],
          [11, 'Fulano'],
        ]),
      ],
      ctx
    );
    slow.deps.readProfile = () => new Promise(() => undefined);
    const started = Date.now();
    await refreshPostWatch(5, slow.deps);
    assert.ok(Date.now() - started < 6000);
    assert.deepEqual(slow.saved[0].postedUserIds, []);
  });

  console.log('scheduler');
  const makeSched = (
    opts: {
      runMs?: number;
      results?: ('done' | 'retry' | 'unchanged')[];
    } = {}
  ) => {
    let t = 1_000_000;
    const timers: { at: number; fn: () => void; id: number; off?: boolean }[] =
      [];
    let seq = 0;
    const calls: number[] = [];
    const gates: (() => void)[] = [];
    let n = 0;
    const sched = createPostWatchScheduler({
      now: () => t,
      setTimer: (fn, ms) => {
        const h = { at: t + ms, fn, id: seq++ };
        timers.push(h);
        return h;
      },
      clearTimer: (h) => {
        (h as { off?: boolean }).off = true;
      },
      run: (topic) => {
        calls.push(topic);
        const result = opts.results?.[n++] ?? 'done';
        return new Promise((resolve) => gates.push(() => resolve(result)));
      },
    });
    const advance = async (ms: number) => {
      t += ms;
      for (const h of timers.filter((x) => !x.off && x.at <= t)) {
        h.off = true;
        h.fn();
      }
      await tick();
    };
    const finish = async () => {
      gates.shift()?.();
      await tick();
      await tick();
    };
    return { sched, calls, advance, finish, gates };
  };

  await test('poke during a read yields exactly one extra read', async () => {
    const s = makeSched();
    s.sched.poke(1);
    await tick();
    assert.deepEqual(s.calls, [1]);
    s.sched.poke(1);
    s.sched.poke(1);
    s.sched.poke(1);
    await s.finish();
    assert.deepEqual(s.calls, [1]);
    await s.advance(5000);
    assert.deepEqual(s.calls, [1, 1]);
    await s.finish();
    await s.advance(60_000);
    assert.deepEqual(s.calls, [1, 1]);
  });
  await test('poke within 5s of the last read waits for the gap', async () => {
    const s = makeSched();
    s.sched.poke(1);
    await s.finish();
    await s.advance(2000);
    s.sched.poke(1);
    s.sched.poke(1);
    await tick();
    assert.deepEqual(s.calls, [1]);
    await s.advance(2999);
    assert.deepEqual(s.calls, [1]);
    await s.advance(1);
    assert.deepEqual(s.calls, [1, 1]);
    await s.finish();
    // after the gap a poke runs at once
    await s.advance(5000);
    s.sched.poke(1);
    await tick();
    assert.deepEqual(s.calls, [1, 1, 1]);
  });
  await test('at most 2 reads at once; the rest queue in order', async () => {
    const s = makeSched();
    [1, 2, 3, 4].forEach((t) => s.sched.poke(t));
    await tick();
    assert.deepEqual(s.calls, [1, 2]);
    assert.equal(s.sched.stats().running, 2);
    await s.finish();
    assert.deepEqual(s.calls, [1, 2, 3]);
    await s.finish();
    assert.deepEqual(s.calls, [1, 2, 3, 4]);
    await s.finish();
    await s.finish();
    assert.equal(s.sched.stats().running, 0);
  });
  await test('nothing new after a poke: reads again, then gives up', async () => {
    const s = makeSched({
      results: ['unchanged', 'unchanged', 'unchanged', 'unchanged'],
    });
    s.sched.poke(1);
    await s.finish();
    for (const [i, wait] of [30_000, 90_000, 240_000].entries()) {
      await s.advance(wait - 1);
      assert.equal(s.calls.length, i + 1);
      await s.advance(1);
      assert.equal(s.calls.length, i + 2);
      await s.finish();
    }
    await s.advance(3_600_000);
    assert.equal(s.calls.length, 4);
  });
  await test('follow-up reads stop when the post shows up', async () => {
    const s = makeSched({ results: ['unchanged', 'done'] });
    s.sched.poke(1);
    await s.finish();
    await s.advance(30_000);
    await s.finish();
    await s.advance(3_600_000);
    assert.deepEqual(s.calls, [1, 1]);
  });
  await test('retries once after 10s on failure, then gives up', async () => {
    const s = makeSched({ results: ['retry', 'retry', 'done'] });
    s.sched.poke(1);
    await s.finish();
    await s.advance(9999);
    assert.deepEqual(s.calls, [1]);
    await s.advance(1);
    assert.deepEqual(s.calls, [1, 1]);
    await s.finish();
    await s.advance(120_000);
    assert.deepEqual(s.calls, [1, 1]);
  });
  await test('a rejected run counts as a failure (retry)', async () => {
    let calls = 0;
    const timers: (() => void)[] = [];
    const sched = createPostWatchScheduler({
      run: async () => {
        calls += 1;
        throw new Error('x');
      },
      setTimer: (fn) => {
        timers.push(fn);
        return fn;
      },
      clearTimer: () => undefined,
    });
    sched.poke(1);
    await tick();
    await tick();
    assert.equal(calls, 1);
    assert.equal(timers.length, 1);
    sched.shutdown();
  });

  console.log('route');
  process.env.FORUM_ORIGIN = 'https://forum.example';
  const { POST, OPTIONS } =
    await import('../app/api/embed/adventures/[topicId]/poke/route');
  const call = (topic: string, origin: string | null, ip = '1.1.1.1') =>
    POST(
      new NextRequest(`http://localhost/api/embed/adventures/${topic}/poke`, {
        method: 'POST',
        headers: {
          ...(origin ? { origin } : {}),
          'x-forwarded-for': ip,
        },
      }),
      { params: Promise.resolve({ topicId: topic }) }
    );
  await test('400 invalid topic, 403 wrong origin', async () => {
    assert.equal((await call('abc', 'https://forum.example')).status, 400);
    assert.equal(
      (await call('1234567890', 'https://forum.example')).status,
      400
    );
    assert.equal((await call('0', 'https://forum.example')).status, 400);
    const bad = await call('5', 'https://evil.example');
    assert.equal(bad.status, 403);
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
    assert.equal((await call('5', null)).status, 403);
  });
  await test('OPTIONS answers 204 for the forum origin', async () => {
    const res = await OPTIONS(
      new NextRequest('http://localhost/x', {
        method: 'OPTIONS',
        headers: { origin: 'https://forum.example' },
      })
    );
    assert.equal(res.status, 204);
    assert.equal(
      res.headers.get('access-control-allow-origin'),
      'https://forum.example'
    );
  });

  const g = globalThis as Record<symbol, unknown>;
  const pokes: number[] = [];
  g[Symbol.for('if-database.postWatchScheduler')] = {
    poke: (t: number) => pokes.push(t),
    stats: () => ({ running: 0, queued: 0, topics: 0 }),
    shutdown: () => undefined,
  };

  const dbEnabled = process.env.ALLOW_DB_TESTS === '1';
  const TOPIC = 990000000 + 800;
  const TOPIC_NONE = 990000000 + 899;
  if (dbEnabled) {
    const { connectDB, disconnectDB } = await import('../lib/db');
    await connectDB();
    const { default: Adventure } = await import('../db/adventures/adventures');
    const { default: Player } = await import('../db/players/players');
    const cleanup = async () => {
      await Adventure.deleteMany({ forumTopicId: { $gte: 990000000 } });
      await Player.deleteMany({ slug: /^zz-adv-test-/ });
    };
    try {
      await cleanup();
      const svc = await import('../services/adventure.service');
      await svc.ensureIndexes();
      const mk = (n: number, owner: number, name: string) =>
        Player.create({
          slug: `zz-adv-test-pw-${n}-${Date.now()}`,
          name: `Teste PW ${n}`,
          race: 'Humano',
          gender: 'x',
          class: 'Teste',
          level: 1,
          experience: { current: 0, nextLevel: 0 },
          ownerForumUserId: owner,
          ownerUsername: name,
          status: 'approved',
        });
      const a = await mk(1, 987680001, 'zz-pw-um');
      const b = await mk(2, 987680002, 'zz-pw-dois');
      await Adventure.create({
        forumTopicId: TOPIC,
        narratorForumUserId: 987680000,
        narratorUsername: 'zz-pw-nar',
        status: 'active',
        participants: [a, b].map((p) => ({
          playerId: p._id,
          addedAt: new Date(),
          addedByForumUserId: 987680000,
        })),
      });
      const readAdv = () => Adventure.findOne({ forumTopicId: TOPIC }).lean();

      await test('db: writes postWatch, leaves updatedAt alone, only if changed', async () => {
        const before = await readAdv();
        const reads = [
          ok([
            [10, 'zz-pw-nar'],
            [11, 'zz-pw-um'],
          ]),
          ok([
            [10, 'zz-pw-nar'],
            [11, 'zz-pw-um'],
          ]),
          ok([
            [10, 'zz-pw-nar'],
            [11, 'zz-pw-um'],
            [12, 'zz-pw-dois'],
          ]),
          { ok: false, problem: 'gone' } as TopicTailResult,
        ];
        let i = 0;
        let clock = 0;
        const deps: IPostWatchDeps = {
          reader: async () => reads[i++],
          now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)),
        };
        assert.equal(await refreshPostWatch(TOPIC, deps), 'updated');
        let adv = await readAdv();
        assert.equal(adv?.postWatch?.roundPostId, 10);
        assert.deepEqual(adv?.postWatch?.postedUserIds, [987680001]);
        assert.equal(String(adv?.updatedAt), String(before?.updatedAt));
        const readAt = String(adv?.postWatch?.readAt);
        assert.equal(await refreshPostWatch(TOPIC, deps), 'unchanged');
        adv = await readAdv();
        assert.equal(String(adv?.postWatch?.readAt), readAt);
        assert.equal(await refreshPostWatch(TOPIC, deps), 'updated');
        adv = await readAdv();
        assert.deepEqual(adv?.postWatch?.postedUserIds, [987680001, 987680002]);
        assert.equal(await refreshPostWatch(TOPIC, deps), 'updated');
        adv = await readAdv();
        assert.equal(adv?.postWatch?.problem, 'gone');
        assert.equal(String(adv?.updatedAt), String(before?.updatedAt));
      });
      await test('db: a changed narrator blocks the write', async () => {
        const ctx = await (
          await import('../services/adventurePostWatch.service')
        ).loadPostWatchContext(TOPIC);
        assert.ok(ctx);
        await Adventure.updateOne(
          { forumTopicId: TOPIC },
          { $set: { narratorForumUserId: 987680009 } },
          { timestamps: false }
        );
        await (
          await import('../services/adventurePostWatch.service')
        ).savePostWatch(ctx, {
          lastPostId: 99,
          postCount: 99,
          pageSize: 25,
          roundPostId: 99,
          postedUserIds: [],
          readAt: new Date(),
        });
        const adv = await readAdv();
        assert.notEqual(adv?.postWatch?.lastPostId, 99);
        await Adventure.updateOne(
          { forumTopicId: TOPIC },
          { $set: { narratorForumUserId: 987680000 } },
          { timestamps: false }
        );
      });
      await test('db route: 200 without adventure, 202 with it', async () => {
        const none = await call(
          String(TOPIC_NONE),
          'https://forum.example',
          '2.2.2.2'
        );
        assert.equal(none.status, 200);
        assert.deepEqual(await none.json(), { accepted: false });
        const yes = await call(
          String(TOPIC),
          'https://forum.example',
          '2.2.2.2'
        );
        assert.equal(yes.status, 202);
        assert.deepEqual(await yes.json(), { accepted: true });
        assert.deepEqual(pokes, [TOPIC]);
      });
    } finally {
      await cleanup();
      await disconnectDB();
    }
  } else {
    console.log('  (db tests skipped: ALLOW_DB_TESTS=1 not set)');
  }

  await test('429 after 30 pokes per minute from one IP', async () => {
    // Topic 5 never reaches the DB check unless allowed; use a fresh IP and
    // count statuses: the 31st must be 429 and the earlier ones are not.
    let last = 0;
    let first429 = -1;
    for (let n = 1; n <= 31; n += 1) {
      const res = await call('5', 'https://forum.example', '3.3.3.3').catch(
        () => null
      );
      last = res?.status ?? 0;
      if (last === 429 && first429 < 0) first429 = n;
    }
    assert.equal(first429, 31);
  });

  if (failed) {
    console.error(`\n${failed} failed`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
