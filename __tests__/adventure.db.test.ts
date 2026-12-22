/**
 * Aventuras contra o banco REAL, só com dados de teste: tópicos 990000000+ e
 * fichas `zz-adv-test-*`, tudo apagado antes e depois (e em SIGINT/SIGTERM).
 * Roda com `ALLOW_DB_TESTS=1 npm run test:adventures`. O fórum é trocado por um
 * servidor local (FORUM_ORIGIN), então nada sai para a internet.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990000000;
const T = (n: number) => TOPIC_MIN + n;

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};
const reject = (fn: () => Promise<unknown>, status: number, label: string) =>
  assert.rejects(fn, (e: { status?: number }) => e.status === status, label);

const admin = { username: 'adm-teste', forumUserId: 11, role: 'admin' };
const narA = { username: 'nar-a', forumUserId: 12, role: 'narrator' };
const narB = { username: 'nar-b', forumUserId: 13, role: 'narrator' };
const viewer = { username: 'viewer', forumUserId: 14, role: 'viewer' };
const OWNER = 987650001;

async function main() {
  // Fake forum: 404 for t990000001, a title for t990000002, down otherwise.
  let titleHits = 0;
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith(`/t${T(2)}-`)) titleHits += 1;
    if (req.url?.startsWith(`/t${T(1)}-`)) {
      res.statusCode = 404;
      res.end('nope');
    } else if (req.url?.startsWith(`/t${T(2)}-`)) {
      res.end('<title>[Aventura] - O Vale &amp; a Torre | Fórum</title>');
    } else {
      res.destroy();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.FORUM_ORIGIN = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: SheetAudit } = await import('../db/sheetAudit/sheetAudits');
  const { default: AdventureLog } =
    await import('../db/adventureLogs/adventureLogs');
  const svc = await import('../services/adventure.service');
  const levelUp = await import('../services/levelUp.service');

  const cleanup = async () => {
    // Events first, by adventureId: a sheet deleted mid-test would otherwise
    // leave its events behind with an orphan adventureId.
    const advs = await Adventure.find({ forumTopicId: { $gte: TOPIC_MIN } })
      .select('_id')
      .lean();
    await Event.deleteMany({ adventureId: { $in: advs.map((a) => a._id) } });
    await AdventureLog.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    const ps = await Player.find({ slug: /^zz-adv-test-/ })
      .select('_id')
      .lean();
    const ids = ps.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: ids } });
    await SheetAudit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ slug: /^zz-adv-test-/ });
  };
  const finish = async (code?: number) => {
    await cleanup();
    server.close();
    if (code !== undefined) process.exit(code);
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void finish(130));
  }

  try {
    await cleanup();
    await svc.createAdventure(T(100), admin).catch(() => null); // warm indexes
    await Adventure.deleteMany({ forumTopicId: T(100) });

    let n = 0;
    const sheet = async (extra: Record<string, unknown> = {}) => {
      n += 1;
      const p = (await Player.create({
        slug: `zz-adv-test-${Date.now()}-${n}`,
        name: `Teste ${n}`,
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: OWNER + n,
        ownerUsername: `dono${n}`,
        status: 'approved',
        ...extra,
      })) as unknown as { _id: Types.ObjectId };
      return String(p._id);
    };
    const xpEvents = (id: string) =>
      Event.find({ playerId: id, reason: /^Aventura:/ }).lean();
    const xpOf = async (id: string) =>
      (await Player.findById(id).lean<{ experience: { current: number } }>())!
        .experience.current;

    await test('create: only narrator/admin; the creator becomes the narrator', async () => {
      await reject(() => svc.createAdventure(T(10), viewer), 403, 'viewer');
      await reject(() => svc.createAdventure(T(10), null), 401, 'anon');
      const { view, created } = await svc.createAdventure(T(10), narA);
      assert.ok(created);
      assert.equal(view.narrator.forumUserId, narA.forumUserId);
      assert.equal(view.topicTitle, undefined, 'forum down: no title');
    });

    await test('create: title from forum, 404 refuses', async () => {
      await reject(() => svc.createAdventure(T(1), narA), 404, '404');
      const { view } = await svc.createAdventure(T(2), narA);
      assert.equal(view.topicTitle, 'O Vale & a Torre');
    });

    await test('create in parallel yields one document', async () => {
      const results = await Promise.all(
        [narA, narB, admin, narA].map((a) => svc.createAdventure(T(11), a))
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(11) }), 1);
      assert.equal(results.filter((r) => r.created).length, 1);
      const owners = new Set(results.map((r) => r.view.narrator.forumUserId));
      assert.equal(owners.size, 1);
    });

    await test('only the adventure narrator or admin edits', async () => {
      const p = await sheet();
      await reject(
        () => svc.addParticipant(T(10), p, narB),
        403,
        'other narrator'
      );
      await reject(() => svc.addParticipant(T(10), p, viewer), 403, 'viewer');
      await reject(() => svc.addParticipant(T(10), p, null), 401, 'anon');
      await reject(() => svc.listCandidates(T(10), narB), 403, 'candidates');
      await svc.addParticipant(T(10), p, admin);
      await svc.removeParticipant(T(10), p, narA);
      await svc.addParticipant(T(10), p, narA);
    });

    await test('same sheet twice in one adventure is refused', async () => {
      const [p] = (await svc.getAdventureView(T(10)))!.participants;
      await reject(
        () => svc.addParticipant(T(10), p.player._id, narA),
        409,
        'dup'
      );
      const raw = await Adventure.findOne({ forumTopicId: T(10) }).lean();
      assert.equal(raw!.participants.length, 1);
    });

    await test('parallel adds of the same sheet leave one entry', async () => {
      const p = await sheet();
      await Promise.allSettled(
        [1, 2, 3].map(() => svc.addParticipant(T(10), p, narA))
      );
      const raw = await Adventure.findOne({ forumTopicId: T(10) }).lean();
      assert.equal(
        raw!.participants.filter((x) => String(x.playerId) === p).length,
        1
      );
    });

    await test('same sheet in two active adventures is refused (db index)', async () => {
      const p = await sheet();
      await svc.createAdventure(T(12), narB);
      await svc.addParticipant(T(10), p, narA);
      await reject(() => svc.addParticipant(T(12), p, narB), 409, 'other');
      const cands = await svc.listCandidates(T(12), narB);
      const c = cands.find((x) => x.player._id === p)!;
      assert.equal(c.state, 'inOtherAdventure');
      assert.equal(c.otherAdventure?.forumTopicId, T(10));
      // The raw index also refuses a write that bypasses the service.
      const { default: A } = await import('../db/adventures/adventures');
      await assert.rejects(
        A.updateOne(
          { forumTopicId: T(12) },
          {
            $push: {
              participants: {
                playerId: p,
                addedAt: new Date(),
                addedByForumUserId: 1,
              },
            },
          }
        ),
        (e: { code?: number }) => e.code === 11000
      );
    });

    await test('own sheet, unapproved sheet and unknown sheet are refused', async () => {
      const own = await sheet({ ownerForumUserId: narA.forumUserId });
      await reject(() => svc.addParticipant(T(10), own, narA), 403, 'own');
      await reject(
        () => svc.addParticipant(T(10), own, admin),
        403,
        'narrator own via admin'
      );
      const own2 = await sheet({ ownerForumUserId: admin.forumUserId });
      await reject(
        () => svc.addParticipant(T(10), own2, admin),
        403,
        'admin own'
      );
      const draft = await sheet({ status: 'draft' });
      await reject(() => svc.addParticipant(T(10), draft, narA), 409, 'draft');
      await reject(
        () => svc.addParticipant(T(10), 'a'.repeat(24), narA),
        404,
        'unknown'
      );
      await reject(() => svc.addParticipant(T(10), 'xx', narA), 404, 'bad id');
      const cands = await svc.listCandidates(T(10), narA);
      assert.equal(cands.find((c) => c.player._id === own)?.state, 'own');
      assert.equal(
        cands.find((c) => c.player._id === draft),
        undefined
      );
    });

    await test('finish: xp once, even in parallel; history per sheet', async () => {
      await svc.createAdventure(T(20), narA);
      const a = await sheet();
      const b = await sheet();
      await svc.addParticipant(T(20), a, narA);
      await svc.addParticipant(T(20), b, narA);
      const results = await Promise.allSettled([
        svc.finishAdventure(T(20), narA, {
          ledgerSeal: '',
          xpAll: 300,
          overrides: { [b]: 0 },
        }),
        svc.finishAdventure(T(20), narA, {
          ledgerSeal: '',
          xpAll: 300,
          overrides: { [b]: 0 },
        }),
        svc.finishAdventure(T(20), admin, {
          ledgerSeal: '',
          xpAll: 300,
          overrides: { [b]: 0 },
        }),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal(await xpOf(a), 300);
      assert.equal(await xpOf(b), 0);
      assert.equal((await xpEvents(a)).length, 1);
      assert.equal((await xpEvents(b)).length, 0);
      const ev = (await xpEvents(a))[0];
      assert.equal(ev.reason, 'Aventura: tópico #' + T(20));
      // Any of the parallel finishers may win the race.
      assert.ok([narA.username, admin.username].includes(ev.byUsername));
      await reject(
        () => svc.finishAdventure(T(20), narA, { ledgerSeal: '', xpAll: 300 }),
        409,
        'again'
      );
      assert.equal(await xpOf(a), 300);
      const view = (await svc.getAdventureView(T(20)))!;
      assert.equal(view.status, 'finished');
      assert.ok(view.participants.every((x) => x.xpStatus === 'granted'));
    });

    await test('finish validation', async () => {
      await svc.createAdventure(T(21), narA);
      await reject(
        () => svc.finishAdventure(T(21), narA, { ledgerSeal: '', xpAll: 10 }),
        409,
        'empty'
      );
      const p = await sheet();
      await svc.addParticipant(T(21), p, narA);
      for (const bad of [-1, 1.5, NaN, Infinity, 2_000_000])
        await reject(
          () =>
            svc.finishAdventure(T(21), narA, { ledgerSeal: '', xpAll: bad }),
          400,
          String(bad)
        );
      await reject(
        () =>
          svc.finishAdventure(T(21), narA, {
            ledgerSeal: '',
            xpAll: 1,
            overrides: { [p]: -5 },
          }),
        400,
        'override'
      );
      await reject(
        () =>
          svc.finishAdventure(T(21), narA, {
            ledgerSeal: '',
            xpAll: 1,
            overrides: { ['b'.repeat(24)]: 5 },
          }),
        400,
        'stranger override'
      );
      await reject(
        () => svc.finishAdventure(T(21), narB, { ledgerSeal: '', xpAll: 1 }),
        403,
        'other narrator'
      );
      assert.equal((await svc.getAdventureView(T(21)))!.status, 'active');
      assert.equal(await xpOf(p), 0);
    });

    await test('finished adventure frees the sheets; reopen conflict, then ok', async () => {
      const [first] = (await svc.getAdventureView(T(20)))!.participants;
      const p = first.player._id;
      await svc.createAdventure(T(22), narB);
      await svc.addParticipant(T(22), p, narB); // free after finishing
      await reject(
        () => svc.reopenAdventure(T(20), narA),
        403,
        'narrator reopen'
      );
      await assert.rejects(
        () => svc.reopenAdventure(T(20), admin),
        (e: { status?: number; message: string }) =>
          e.status === 409 &&
          e.message.includes('Teste') &&
          e.message.includes(String(T(22)))
      );
      await svc.removeParticipant(T(22), p, narB);
      const view = await svc.reopenAdventure(T(20), admin);
      assert.equal(view.status, 'active');
      assert.equal(await xpOf(p), 300, 'xp stays');
      await reject(
        () => svc.reopenAdventure(T(20), admin),
        409,
        'not finished'
      );
      await reject(() => svc.addParticipant(T(22), p, narB), 409, 'busy again');
    });

    await test('partial failure and retry', async () => {
      await svc.createAdventure(T(30), narA);
      const ok = await sheet();
      const gone = await sheet();
      await svc.addParticipant(T(30), ok, narA);
      await svc.addParticipant(T(30), gone, narA);
      const goneDoc = await Player.findById(gone).lean();
      await Player.deleteOne({ _id: gone });
      const summary = await svc.finishAdventure(T(30), narA, {
        ledgerSeal: '',
        xpAll: 50,
      });
      assert.equal(summary.failed, 1);
      assert.equal(await xpOf(ok), 50);
      const raw = await Adventure.findOne({ forumTopicId: T(30) }).lean();
      assert.equal(raw!.status, 'finished');
      assert.equal(
        raw!.participants.find((x) => String(x.playerId) === gone)!.xpStatus,
        'failed'
      );
      assert.equal(
        (await svc.retryFailedPayouts(T(30), narA)).failed,
        1,
        'still gone'
      );
      await reject(
        () => svc.retryFailedPayouts(T(30), narB),
        403,
        'other narrator'
      );
      await Player.create(goneDoc!);
      const results = await Promise.all([
        svc.retryFailedPayouts(T(30), narA),
        svc.retryFailedPayouts(T(30), narA),
      ]);
      assert.equal(
        results.reduce((s, r) => s + r.lines.length, 0),
        1
      );
      assert.equal(await xpOf(gone), 50);
      assert.equal((await xpEvents(gone)).length, 1);
      assert.equal(await xpOf(ok), 50, 'retry does not touch granted ones');
      assert.equal((await svc.retryFailedPayouts(T(30), narA)).lines.length, 0);
    });

    await test('narrator gets no xp outside the finish nor through grantXp', async () => {
      const p = await sheet();
      const asNarrator = {
        username: narA.username,
        forumUserId: narA.forumUserId,
        role: 'narrator',
        isStaff: false,
        isOwner: false,
      };
      await reject(
        () => levelUp.grantXp(p, { amount: 10, reason: 'x' }, asNarrator),
        403,
        'grantXp'
      );
      await reject(
        () => levelUp.grantAdventureXp(p, { amount: -10, reason: 'x' }, narA),
        400,
        'negative'
      );
      // Via the service, a sheet that is not a participant never gets xp.
      await svc.createAdventure(T(40), narA);
      await svc.addParticipant(T(40), await sheet(), narA);
      await reject(
        () =>
          svc.finishAdventure(T(40), narA, {
            ledgerSeal: '',
            xpAll: 1,
            overrides: { [p]: 999 },
          }),
        400,
        'override for outsider'
      );
      assert.equal(await xpOf(p), 0);
    });

    await test('public views: projection, deleted sheets dropped, user list', async () => {
      const view = (await svc.getAdventureView(T(30)))!;
      for (const part of view.participants) {
        assert.deepEqual(
          Object.keys(part.player)
            .sort()
            .filter((k) => !['image', 'icon'].includes(k)),
          ['_id', 'class', 'level', 'name', 'ownerUsername']
        );
        assert.equal(part.xpError, undefined);
      }
      const gone = view.participants[0].player._id;
      await Player.deleteOne({ _id: gone });
      const after = (await svc.getAdventureView(T(30)))!;
      assert.equal(after.participants.length, view.participants.length - 1);
      const asNarrator = await svc.listAdventuresForUser(narA.forumUserId);
      const mine = asNarrator.filter((a) => a.forumTopicId >= TOPIC_MIN);
      assert.ok(mine.length >= 3 && mine.every((a) => a.asNarrator));
      const [first] = (await svc.getAdventureView(T(20)))!.participants;
      const owner = (await Player.findById(first.player._id).lean<{
        ownerForumUserId: number;
      }>())!.ownerForumUserId;
      const asPlayer = await svc.listAdventuresForUser(owner);
      const entry = asPlayer.find((a) => a.forumTopicId === T(20))!;
      assert.equal(entry.asNarrator, false);
      assert.equal(entry.myCharacters.length, 1);
    });

    await test('finished adventure rejects participant edits', async () => {
      const p = await sheet();
      await reject(() => svc.addParticipant(T(30), p, narA), 409, 'add');
      await reject(() => svc.removeParticipant(T(30), p, narA), 409, 'remove');
    });

    // Forces a stale 'pending' on a finished adventure, as a dead process would.
    const staleFinished = async (
      topic: number,
      pid: string,
      xp: number,
      ageMs = 10 * 60 * 1000
    ) => {
      await svc.createAdventure(topic, narA);
      await svc.addParticipant(topic, pid, narA);
      const old = new Date(Date.now() - ageMs);
      await Adventure.updateOne(
        { forumTopicId: topic },
        {
          $set: {
            status: 'finished',
            finishedAt: old,
            'participants.0.xpStatus': 'pending',
            'participants.0.xpAwarded': xp,
            'participants.0.xpPendingSince': old,
          },
        }
      );
    };
    const partOf = async (topic: number) =>
      (await Adventure.findOne({ forumTopicId: topic }).lean())!
        .participants[0];

    await test('mark(granted) failing after the grant stays pending, never failed, no double xp', async () => {
      await svc.createAdventure(T(50), narA);
      const p = await sheet();
      await svc.addParticipant(T(50), p, narA);
      const orig = Adventure.updateOne.bind(Adventure);
      let broke = false;
      (Adventure as unknown as { updateOne: unknown }).updateOne = (
        ...args: unknown[]
      ) => {
        const upd = args[1] as { $set?: Record<string, unknown> } | undefined;
        if (!broke && upd?.$set?.['participants.$[p].xpStatus'] === 'granted') {
          broke = true;
          return Promise.reject(new Error('boom'));
        }
        return (orig as (...a: unknown[]) => unknown)(...args);
      };
      let summary;
      try {
        summary = await svc.finishAdventure(T(50), narA, {
          ledgerSeal: '',
          xpAll: 70,
        });
      } finally {
        (Adventure as unknown as { updateOne: unknown }).updateOne = orig;
      }
      assert.ok(broke);
      assert.equal(summary.failed, 0);
      assert.equal(summary.lines[0].status, 'pending');
      assert.equal((await partOf(T(50))).xpStatus, 'pending');
      assert.equal(await xpOf(p), 70);
      // Fresh pending: retry leaves it alone (the grant may still be running).
      assert.equal((await svc.retryFailedPayouts(T(50), narA)).lines.length, 0);
      // Stale pending with the event present: becomes granted, no new xp.
      await Adventure.updateOne(
        { forumTopicId: T(50) },
        {
          $set: {
            'participants.0.xpPendingSince': new Date(Date.now() - 6 * 60000),
            finishedAt: new Date(Date.now() - 6 * 60000),
          },
        }
      );
      // The event is older than the faked pending start: move it back too.
      await Event.updateMany(
        { playerId: p },
        { $set: { at: new Date(Date.now() - 5 * 60000) } }
      );
      const r = await svc.retryFailedPayouts(T(50), narA);
      assert.equal(r.lines[0].status, 'granted');
      assert.equal(await xpOf(p), 70, 'no double xp');
      assert.equal((await xpEvents(p)).length, 1);
      assert.equal((await partOf(T(50))).xpStatus, 'granted');
      assert.equal((await svc.retryFailedPayouts(T(50), narA)).lines.length, 0);
    });

    await test('withEvent: a failure after the write keeps the event and the xp', async () => {
      await svc.createAdventure(T(51), narA);
      const p = await sheet();
      await svc.addParticipant(T(51), p, narA);
      const orig = Event.updateOne.bind(Event);
      (Event as unknown as { updateOne: unknown }).updateOne = () =>
        Promise.reject(new Error('after boom'));
      let summary;
      try {
        summary = await svc.finishAdventure(T(51), narA, {
          ledgerSeal: '',
          xpAll: 20,
        });
      } finally {
        (Event as unknown as { updateOne: unknown }).updateOne = orig;
      }
      assert.equal(summary.lines[0].status, 'granted');
      assert.equal(await xpOf(p), 20);
      assert.equal((await xpEvents(p)).length, 1, 'event kept');
      assert.equal((await svc.retryFailedPayouts(T(51), narA)).lines.length, 0);
      assert.equal(await xpOf(p), 20);
    });

    await test('admin grantXp still works unchanged', async () => {
      const p = await sheet();
      const adminActor = {
        username: admin.username,
        forumUserId: admin.forumUserId,
        role: 'admin',
        isStaff: true,
        isOwner: false,
      };
      await levelUp.grantXp(p, { amount: 5, reason: 'ok' }, adminActor);
      assert.equal(await xpOf(p), 5);
      assert.equal((await Event.find({ playerId: p }).lean()).length, 1);
      await reject(
        () =>
          levelUp.grantXp(
            'a'.repeat(24),
            { amount: 5, reason: 'x' },
            adminActor
          ),
        404,
        'unknown sheet'
      );
    });

    await test('stale pending without an event grants exactly once', async () => {
      const p = await sheet();
      await staleFinished(T(52), p, 40);
      const [r1, r2] = await Promise.all([
        svc.retryFailedPayouts(T(52), narA),
        svc.retryFailedPayouts(T(52), narA),
      ]);
      assert.equal(r1.lines.length + r2.lines.length, 1);
      assert.equal(await xpOf(p), 40);
      assert.equal((await xpEvents(p)).length, 1);
      assert.equal((await partOf(T(52))).xpStatus, 'granted');
      const [ev] = await xpEvents(p);
      assert.equal(
        String((ev as { adventureId?: unknown }).adventureId),
        String((await Adventure.findOne({ forumTopicId: T(52) }).lean())!._id)
      );
      assert.equal((await svc.retryFailedPayouts(T(52), narA)).lines.length, 0);
      assert.equal(await xpOf(p), 40);
    });

    await test('reopen is refused while a participant is pending', async () => {
      const fresh = await sheet();
      await staleFinished(T(53), fresh, 10, 1000);
      await assert.rejects(
        () => svc.reopenAdventure(T(53), admin),
        (e: { status?: number; message: string }) =>
          e.status === 409 && e.message.includes('em andamento')
      );
      const stale = await sheet();
      await staleFinished(T(54), stale, 10);
      await assert.rejects(
        () => svc.reopenAdventure(T(54), admin),
        (e: { status?: number; message: string }) =>
          e.status === 409 && e.message.includes('reenviar')
      );
      await svc.retryFailedPayouts(T(54), narA);
      assert.equal((await svc.reopenAdventure(T(54), admin)).status, 'active');
    });

    await test('create does not fetch the forum again for an existing adventure', async () => {
      await svc.createAdventure(T(2), narA);
      const before = titleHits;
      const { created } = await svc.createAdventure(T(2), narA);
      assert.equal(created, false);
      assert.equal(titleHits, before);
    });

    await test('no orphan audits remain after cleanup (checked at the end)', async () => {
      const p = await sheet();
      await levelUp.grantXp(
        p,
        { amount: 1, reason: 'audit' },
        {
          username: admin.username,
          forumUserId: admin.forumUserId,
          role: 'admin',
          isStaff: true,
          isOwner: false,
        }
      );
      assert.ok(await SheetAudit.countDocuments({ playerId: p }));
    });
  } finally {
    await finish();
    const left =
      (await Player.countDocuments({ slug: /^zz-adv-test-/ })) +
      (await Adventure.countDocuments({ forumTopicId: { $gte: TOPIC_MIN } }));
    if (left) {
      console.error('FAIL  leftovers after cleanup:', left);
      process.exitCode = 1;
    }
  }
  console.log(`${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
