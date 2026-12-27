/**
 * Alerts for the forum script: path format, the public routes (validation,
 * 429, 503, SSE) and, with ALLOW_DB_TESTS=1 only, the real read. DB data:
 * topics 990000000+, `zz-adv-test-*`, all removed.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { buildAlertPath } from '../services/adventureAlerts.service';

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

const PATH_RE = /^\/t\d{1,9}(p\d+)?-[a-z0-9-]*#\d+$/;
const TOPIC_MIN = 990000000;
const NAR = 987670100;
const U1 = 987670101;
const U2 = 987670102;
const OTHER = 987670199;

const alertsRoute = () =>
  import('../app/api/embed/adventures/user/[forumUserId]/alerts/route');
const eventsRoute = () =>
  import('../app/api/embed/adventures/user/[forumUserId]/alerts/events/route');
const req = (id: string, suffix = '', ip = '10.0.0.1') =>
  new NextRequest(
    `http://localhost/api/embed/adventures/user/${id}/alerts${suffix}`,
    { headers: { 'x-forwarded-for': ip } }
  );
const ctx = (id: string) => ({ params: Promise.resolve({ forumUserId: id }) });

async function pureTests() {
  await test('path: slug cleaned, empty slug still matches the format', () => {
    assert.equal(buildAlertPath(290, 'a-vila-1', 55), '/t290-a-vila-1#55');
    assert.equal(buildAlertPath(290, undefined, 55), '/t290-#55');
    assert.equal(buildAlertPath(290, 'a', 55, 25, 25), '/t290-a#55');
    assert.equal(buildAlertPath(290, 'a', 55, 26, 25), '/t290p25-a#55');
    assert.equal(buildAlertPath(290, 'a', 55, 51, 25), '/t290p50-a#55');
    assert.equal(buildAlertPath(290, 'Ação "x"/<b>', 5), '/t290-aoxb#5');
    for (const slug of [undefined, '', 'abc', 'x-y-1', '../../etc', 'ÃÇ']) {
      assert.match(buildAlertPath(123456789, slug, 1), PATH_RE);
    }
  });

  await test('both routes answer 400 to a bad user id', async () => {
    for (const id of ['abc', '0', '1234567890', '12.5', '-1', '01', '1e3']) {
      const a = await (await alertsRoute()).GET(req(id), ctx(id));
      assert.equal(a.status, 400, `alerts ${id}`);
      assert.equal(a.headers.get('Cache-Control'), 'no-store');
      const e = await (await eventsRoute()).GET(req(id, '/events'), ctx(id));
      assert.equal(e.status, 400, `events ${id}`);
    }
  });

  await test('OPTIONS answers 204', async () => {
    const o = await (
      await alertsRoute()
    ).OPTIONS(new NextRequest('http://localhost/x', { method: 'OPTIONS' }));
    assert.equal(o.status, 204);
  });
}

async function dbTests() {
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { getAlertsForUser, getAlertStateForUser } =
    await import('../services/adventureAlerts.service');

  const cleanup = async () => {
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    await Player.deleteMany({ slug: /^zz-adv-test-/ });
  };
  try {
    await cleanup();
    const mk = (
      owner: number,
      tag: string,
      status: 'approved' | 'submitted' = 'approved'
    ) =>
      Player.create({
        slug: `zz-adv-test-al-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `Teste ${tag}`,
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: owner,
        ownerUsername: `dono${tag}`,
        status,
      });
    const watch = (extra: object = {}) => ({
      lastPostId: 777,
      postCount: 10,
      pageSize: 25,
      slug: 'a-vila',
      roundPostId: 700,
      postedUserIds: [U2],
      readAt: new Date(),
      ...extra,
    });
    // A sheet can be in only one active adventure: new sheets per adventure.
    let firstSheetId = '';
    const mkAdv = async (n: number, extra: object = {}) => {
      const sheets = [
        await mk(U1, `a${n}`),
        await mk(U2, `b${n}`),
        await mk(OTHER, `p${n}`, 'submitted'),
      ];
      if (!firstSheetId) firstSheetId = String(sheets[0]._id);
      return Adventure.create({
        forumTopicId: TOPIC_MIN + 800 + n,
        topicTitle: `zz-adv-test-al ${n}`,
        narratorForumUserId: NAR,
        narratorUsername: 'narrador-al',
        status: 'active',
        participants: sheets.map((p) => ({
          playerId: p._id,
          addedAt: new Date(),
          addedByForumUserId: NAR,
        })),
        postWatch: watch(),
        ...extra,
      });
    };
    const T = (n: number) => TOPIC_MIN + 800 + n;
    // narratorPosted has its own block; the rest ignores it
    const rest = async (id: number) =>
      (await getAlertsForUser(id)).filter((a) => a.kind !== 'narratorPosted');

    await mkAdv(1);
    await test('last missing player gets lastPlayer, nobody else', async () => {
      const mine = await rest(U1);
      assert.equal(mine.length, 1);
      assert.deepEqual(mine[0], {
        id: `t${T(1)}-r700-last-${U1}`,
        kind: 'lastPlayer',
        topicId: T(1),
        topicTitle: 'zz-adv-test-al 1',
        path: `/t${T(1)}-a-vila#777`,
      });
      assert.match(mine[0].path, PATH_RE);
      assert.deepEqual(await rest(U2), []);
      assert.deepEqual(await rest(NAR), []);
      assert.deepEqual(await rest(OTHER), [], 'pending sheet');
      assert.ok(!JSON.stringify(mine).includes(firstSheetId));
    });

    await test('live without alerts for a participant', async () => {
      const st = await getAlertStateForUser(U2);
      assert.equal(st.live, true);
      assert.deepEqual(st.topicIds, [T(1)]);
      assert.deepEqual(await getAlertStateForUser(987670198), {
        live: false,
        topicIds: [],
        alerts: [],
      });
    });

    await Adventure.updateOne(
      { forumTopicId: T(1) },
      { $set: { 'postWatch.postedUserIds': [U1, U2] } },
      { timestamps: false }
    );
    await test('everyone posted: the narrator gets allPosted', async () => {
      const a = await rest(NAR);
      assert.equal(a.length, 1);
      assert.equal(a[0].kind, 'allPosted');
      assert.equal(a[0].id, `t${T(1)}-r700-all`);
      assert.deepEqual(await rest(U1), []);
    });

    await Adventure.updateOne(
      { forumTopicId: T(1) },
      { $set: { 'postWatch.slug': 'X Y!' } },
      { timestamps: false }
    );
    await test('no valid slug falls back to the empty slug', async () => {
      const a = await rest(NAR);
      assert.equal(a[0].path, `/t${T(1)}-xy#777`);
    });
    await Adventure.updateOne(
      { forumTopicId: T(1) },
      { $unset: { 'postWatch.slug': 1 } },
      { timestamps: false }
    );
    await test('missing slug: /t{id}-#{post}', async () => {
      const a = await rest(NAR);
      assert.equal(a[0].path, `/t${T(1)}-#777`);
      assert.match(a[0].path, PATH_RE);
    });

    await Adventure.updateOne(
      { forumTopicId: T(1) },
      { $set: { 'postWatch.problem': 'gone' } },
      { timestamps: false }
    );
    await test('problem: no alert, still live', async () => {
      assert.deepEqual(await rest(NAR), []);
      assert.equal((await getAlertStateForUser(NAR)).live, true);
    });

    await mkAdv(2, {
      status: 'finished',
      postWatch: watch({ postedUserIds: [] }),
    });
    await mkAdv(3, { postWatch: undefined });
    await mkAdv(4, { postWatch: watch({ roundPostId: null }) });
    await test('finished, unwatched, no round: no alerts', async () => {
      assert.deepEqual(await rest(U1), []);
      const st = await getAlertStateForUser(U1);
      assert.deepEqual(st.topicIds.sort(), [T(1), T(3), T(4)].sort());
      assert.ok(!st.topicIds.includes(T(2)), 'finished is not live');
    });

    // ── playerPosted ──
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    const posters = (list: [number, string, number][]) =>
      list.map(([userId, name, postId]) => ({ userId, name, postId }));
    await mkAdv(6, {
      postWatch: watch({
        postedUserIds: [U2],
        posters: posters([[U2, 'Maelis', 750]]),
      }),
    });
    await test('playerPosted: others and narrator, never the author', async () => {
      const u1 = await rest(U1);
      const posted = u1.filter((a) => a.kind === 'playerPosted');
      assert.deepEqual(posted, [
        {
          id: `t${T(6)}-r700-p750`,
          kind: 'playerPosted',
          topicId: T(6),
          topicTitle: 'zz-adv-test-al 6',
          path: `/t${T(6)}-a-vila#777`,
          actorName: 'Maelis',
        },
      ]);
      assert.match(posted[0].path, PATH_RE);
      assert.ok(
        u1.some((a) => a.kind === 'lastPlayer'),
        'coexists'
      );
      const nar = await rest(NAR);
      assert.equal(nar.filter((a) => a.kind === 'playerPosted').length, 1);
      assert.deepEqual(await rest(U2), [], 'author hears nothing');
      assert.deepEqual(await rest(OTHER), []);
    });

    await Adventure.updateOne(
      { forumTopicId: T(6) },
      {
        $set: {
          'postWatch.postedUserIds': [U1, U2],
          'postWatch.posters': posters([
            [U2, 'Maelis', 760],
            [U1, '<b>Lia\u0007</b>', 755],
          ]),
        },
      },
      { timestamps: false }
    );
    await test('playerPosted: one per author, name cleaned, order by post', async () => {
      const nar = (await rest(NAR)).filter((a) => a.kind === 'playerPosted');
      assert.deepEqual(
        nar.map((a) => [a.id, a.actorName]),
        [
          [`t${T(6)}-r700-p760`, 'Maelis'],
          [`t${T(6)}-r700-p755`, 'b Lia /b'],
        ]
      );
      assert.ok(nar.every((a) => !/[<>\u0000-\u001f]/.test(a.actorName ?? '')));
      const u2 = await rest(U2);
      assert.deepEqual(
        u2.filter((a) => a.kind === 'playerPosted').map((a) => a.id),
        [`t${T(6)}-r700-p755`],
        'U2 hears U1 only'
      );
    });

    await test('playerPosted: missing name arrives empty', async () => {
      await Adventure.updateOne(
        { forumTopicId: T(6) },
        { $set: { 'postWatch.posters': posters([[U2, '', 770]]) } },
        { timestamps: false }
      );
      const a = (await rest(NAR)).filter((x) => x.kind === 'playerPosted');
      assert.equal(a[0].actorName, '');
    });

    await test('playerPosted: narrator post (no posters) and null round: none', async () => {
      await Adventure.updateOne(
        { forumTopicId: T(6) },
        { $set: { 'postWatch.posters': [], 'postWatch.roundPostId': 800 } },
        { timestamps: false }
      );
      assert.ok(!(await rest(U1)).some((a) => a.kind === 'playerPosted'));
      await Adventure.updateOne(
        { forumTopicId: T(6) },
        {
          $set: {
            'postWatch.roundPostId': null,
            'postWatch.posters': posters([[U2, 'Maelis', 750]]),
          },
        },
        { timestamps: false }
      );
      assert.deepEqual(await rest(U1), []);
      assert.deepEqual(await rest(NAR), []);
    });

    await test('posters never leak through toView / toPublicStatus', async () => {
      const { toView, toPublicStatus } =
        await import('../services/adventure.service');
      const adv = await Adventure.findOne({ forumTopicId: T(6) }).lean();
      assert.ok(adv);
      const view = JSON.stringify(
        await toView(adv as unknown as Parameters<typeof toView>[0], true)
      );
      const pub = JSON.stringify(
        toPublicStatus(
          adv as unknown as Parameters<typeof toPublicStatus>[0],
          []
        )
      );
      for (const out of [view, pub]) {
        assert.ok(!out.includes('Maelis'));
        assert.ok(!out.includes('posters'));
        assert.ok(!out.includes('postWatch'));
      }
    });

    // ── narratorPosted ──
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    await mkAdv(7, {
      narratorUsername: 'Mestre Zé',
      postWatch: watch({ postedUserIds: [U2] }),
    });
    const narratorAlerts = async (id: number) =>
      (await getAlertsForUser(id)).filter((a) => a.kind === 'narratorPosted');
    await test('narratorPosted: players hear it, the narrator does not', async () => {
      assert.deepEqual(await narratorAlerts(U1), [
        {
          id: `t${T(7)}-r700-narrator`,
          kind: 'narratorPosted',
          topicId: T(7),
          topicTitle: 'zz-adv-test-al 7',
          path: `/t${T(7)}-a-vila#777`,
          actorName: 'Mestre Zé',
        },
      ]);
      assert.match((await narratorAlerts(U1))[0].path, PATH_RE);
      assert.equal((await narratorAlerts(U2)).length, 1, 'even who posted');
      assert.deepEqual(await narratorAlerts(NAR), []);
      assert.deepEqual(await narratorAlerts(OTHER), [], 'pending sheet');
      const u1 = await getAlertsForUser(U1);
      assert.ok(
        u1.some((a) => a.kind === 'lastPlayer'),
        'coexists with lastPlayer'
      );
    });

    await test('narratorPosted: a new narrator post is a new key', async () => {
      await Adventure.updateOne(
        { forumTopicId: T(7) },
        {
          $set: {
            'postWatch.roundPostId': 900,
            'postWatch.postedUserIds': [],
          },
        },
        { timestamps: false }
      );
      const a = await narratorAlerts(U1);
      assert.deepEqual(
        a.map((x) => [x.id, x.path]),
        [[`t${T(7)}-r900-narrator`, `/t${T(7)}-a-vila#777`]]
      );
    });

    await test('narratorPosted: missing and malicious names', async () => {
      await Adventure.updateOne(
        { forumTopicId: T(7) },
        { $set: { narratorUsername: '<img src=x onerror=alert(1)>' } },
        { timestamps: false }
      );
      assert.equal(
        (await narratorAlerts(U1))[0].actorName,
        'img src=x onerror=alert(1)'
      );
      await Adventure.updateOne(
        { forumTopicId: T(7) },
        { $set: { narratorUsername: '' } },
        { timestamps: false }
      );
      assert.equal((await narratorAlerts(U1))[0].actorName, '');
    });

    await test('narratorPosted: no round, problem, finished, no players: none', async () => {
      const t = { forumTopicId: T(7) };
      const set = (o: object) =>
        Adventure.updateOne(t, { $set: o }, { timestamps: false });
      await set({ 'postWatch.roundPostId': null });
      assert.deepEqual(await narratorAlerts(U1), []);
      await set({ 'postWatch.roundPostId': 900, 'postWatch.problem': 'login' });
      assert.deepEqual(await narratorAlerts(U1), []);
      await set({ 'postWatch.problem': null, status: 'finished' });
      assert.deepEqual(await narratorAlerts(U1), []);
      await set({ status: 'active' });
      assert.equal((await narratorAlerts(U1)).length, 1);
      // nobody expected: the only sheets left are pending
      await Player.updateMany(
        { slug: /^zz-adv-test-al-[ab]7-/ },
        { $set: { status: 'submitted' } }
      );
      assert.deepEqual(await getAlertsForUser(U1), []);
    });

    await test('route: shape, no-store, 429 after the window', async () => {
      const { GET } = await alertsRoute();
      await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
      await mkAdv(5);
      const res = await GET(req(String(U1), '', '10.9.9.9'), ctx(String(U1)));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('Cache-Control'), 'no-store');
      const body = await res.json();
      assert.deepEqual(Object.keys(body).sort(), ['alerts', 'live']);
      assert.equal(body.live, true);
      const last1 = body.alerts.find(
        (a: { kind: string }) => a.kind === 'lastPlayer'
      );
      assert.deepEqual(Object.keys(last1).sort(), [
        'id',
        'kind',
        'path',
        'topicId',
        'topicTitle',
      ]);
      let last = res;
      for (let i = 0; i < 70; i += 1) {
        last = await GET(req(String(U1), '', '10.9.9.9'), ctx(String(U1)));
      }
      assert.equal(last.status, 429);
      const other = await GET(req(String(U1), '', '10.9.9.8'), ctx(String(U1)));
      assert.equal(other.status, 200, 'limit is per IP');
    });

    await test('events: ready, then 503 beyond 4 per user', async () => {
      const { GET } = await eventsRoute();
      const { adventureEvents } = await import('../lib/adventureEvents');
      const ctrls = Array.from({ length: 5 }, () => new AbortController());
      const out = [];
      for (const c of ctrls.slice(0, 4)) {
        const r = await GET(
          new NextRequest('http://localhost/e', {
            headers: { 'x-forwarded-for': '10.1.1.1' },
            signal: c.signal,
          }),
          ctx(String(U1))
        );
        assert.equal(r.status, 200);
        assert.match(r.headers.get('Content-Type') ?? '', /text\/event-stream/);
        out.push(r);
      }
      const first = await out[0].body!.getReader().read();
      assert.match(new TextDecoder().decode(first.value), /event: ready/);
      const fifth = await GET(req(String(U1), '/events'), ctx(String(U1)));
      assert.equal(fifth.status, 503);
      assert.equal(fifth.headers.get('Retry-After'), '30');
      ctrls.forEach((c) => c.abort());
      adventureEvents().shutdown();
    });

    await test('events: 204 without a stream when not live', async () => {
      const { GET } = await eventsRoute();
      const { adventureEvents } = await import('../lib/adventureEvents');
      const r = await GET(
        req('987670198', '/events', '10.2.2.2'),
        ctx('987670198')
      );
      assert.equal(r.status, 204);
      assert.equal(r.headers.get('Cache-Control'), 'no-store');
      assert.equal(r.body, null);
      assert.equal(adventureEvents().stats().total, 0);
    });

    await test('events: 429 per IP after 20 attempts', async () => {
      const { GET } = await eventsRoute();
      let last = await GET(
        req('987670198', '/events', '10.3.3.3'),
        ctx('987670198')
      );
      for (let i = 0; i < 20; i += 1) {
        last = await GET(
          req('987670198', '/events', '10.3.3.3'),
          ctx('987670198')
        );
      }
      assert.equal(last.status, 429);
      assert.equal(last.headers.get('Retry-After'), '30');
      const other = await GET(
        req('987670198', '/events', '10.3.3.4'),
        ctx('987670198')
      );
      assert.equal(other.status, 204, 'limit is per IP');
    });
  } finally {
    await cleanup();
    await disconnectDB();
  }
}

async function main() {
  await pureTests();
  if (process.env.ALLOW_DB_TESTS === '1') await dbTests();
  else console.log('  (testes de banco pulados: ALLOW_DB_TESTS=1)');
  if (failed) {
    console.error(`${failed} failing`);
    process.exit(1);
  }
  console.log('adventureAlerts: ok');
  process.exit(0);
}
void main();
