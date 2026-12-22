/**
 * Serviço admin de aventuras contra o banco REAL, só com dados de teste:
 * tópicos 990000500..990000899, fichas `zz-advadm-test-*`, usuários
 * `zz-advadm-*` (forumUserId 98765xxxx), tudo apagado antes e depois (e em
 * SIGINT/SIGTERM). Roda com `ALLOW_DB_TESTS=1 npm run test:adventures`. O
 * fórum é trocado por um servidor local (FORUM_ORIGIN).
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

const TOPIC_MIN = 990000500;
const TOPIC_MAX = 990000900; // exclusive: adventureLog.db.test.ts starts here
const T = (n: number) => TOPIC_MIN + n;
const inRange = { $gte: TOPIC_MIN, $lt: TOPIC_MAX };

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

const IDS = {
  admin: 987651001,
  n1: 987651002,
  n2: 987651003,
  viewer: 987651004,
  ghost: 987651999, // no user with this id
};
const sheetOwner = (n: number) => 987659000 + n;

type Forum = 'down' | '404' | string; // string = page title

async function main() {
  // Fake forum: per topic, a title, a 404 or "down" (connection destroyed).
  const forum = new Map<number, Forum>();
  const server = http.createServer((req, res) => {
    const id = Number(/^\/t(\d+)-/.exec(req.url ?? '')?.[1]);
    const mode = forum.get(id) ?? 'down';
    if (mode === 'down') res.destroy();
    else if (mode === '404') {
      res.statusCode = 404;
      res.end('nope');
    } else res.end(`<title>[Aventura] - ${mode} | Fórum</title>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.FORUM_ORIGIN = origin;

  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: User } = await import('../db/users/users');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: SheetAudit } = await import('../db/sheetAudit/sheetAudits');
  const { default: Log } = await import('../db/adventureLogs/adventureLogs');
  const svc = await import('../services/adventureAdmin.service');
  const { buildAdventureListQuery } = await import('../lib/adventure');
  const base = await import('../services/adventure.service');
  const { listAdventureLogs, recordAdventureLog } =
    await import('../services/adventureLog.service');
  type Actor = import('../services/adventure.service').IAdventureActor;
  type AdventureLogAction =
    import('../db/adventureLogs/adventureLog').AdventureLogAction;

  // Ids of every adventure this run created, even after it was deleted: the
  // XP events keep an orphan adventureId and are swept by it.
  const seenAdventureIds = new Set<string>();

  const cleanup = async () => {
    const advs = await Adventure.find({ forumTopicId: inRange })
      .select('_id')
      .lean();
    for (const a of advs) seenAdventureIds.add(String(a._id));
    const ids = [...seenAdventureIds];
    // Events before the adventures (by adventureId) and before the sheets (by
    // playerId): either order alone leaves orphans.
    await Event.deleteMany({ adventureId: { $in: ids } });
    const ps = await Player.find({ slug: /^zz-advadm-test-/ })
      .select('_id')
      .lean();
    const pids = ps.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: pids } });
    await SheetAudit.deleteMany({ playerId: { $in: pids } });
    await Adventure.deleteMany({ forumTopicId: inRange });
    await Log.deleteMany({ forumTopicId: inRange });
    await Player.deleteMany({ slug: /^zz-advadm-test-/ });
    await User.deleteMany({ username: /^zz-advadm-/ });
  };
  const leftovers = async () => {
    const pids = (
      await Player.find({ slug: /^zz-advadm-test-/ })
        .select('_id')
        .lean()
    ).map((p) => p._id);
    const counts = {
      adventures: await Adventure.countDocuments({ forumTopicId: inRange }),
      players: pids.length,
      users: await User.countDocuments({ username: /^zz-advadm-/ }),
      logs: await Log.countDocuments({ forumTopicId: inRange }),
      eventsByAdventure: await Event.countDocuments({
        adventureId: { $in: [...seenAdventureIds] },
      }),
      eventsByPlayer: await Event.countDocuments({ playerId: { $in: pids } }),
      audits: await SheetAudit.countDocuments({ playerId: { $in: pids } }),
    };
    return { counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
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
    await base.ensureIndexes();

    // ── Fixtures ────────────────────────────────────────
    const mkUser = (
      username: string,
      role: 'admin' | 'narrator' | 'viewer',
      forumUserId?: number
    ) =>
      User.create({
        username,
        role,
        provider: 'forum',
        ...(forumUserId ? { forumUserId } : {}),
      });
    await mkUser('zz-advadm-admin', 'admin', IDS.admin);
    await mkUser('zz-advadm-n1', 'narrator', IDS.n1);
    await mkUser('zz-advadm-n2', 'narrator', IDS.n2);
    await mkUser('zz-advadm-nolink', 'narrator');
    await mkUser('zz-advadm-viewer', 'viewer', IDS.viewer);

    const admin: Actor = {
      username: 'zz-advadm-admin',
      forumUserId: IDS.admin,
      role: 'admin',
    };
    const unlinkedAdmin = {
      username: 'zz-advadm-admin',
      role: 'admin',
    } as unknown as Actor;
    const narrator: Actor = {
      username: 'zz-advadm-n1',
      forumUserId: IDS.n1,
      role: 'narrator',
    };

    let n = 0;
    const sheet = async (
      extra: Record<string, unknown> = {},
      owner = sheetOwner(n + 1)
    ) => {
      n += 1;
      const p = (await Player.create({
        slug: `zz-advadm-test-${Date.now()}-${n}`,
        name: `zz-advadm-test ${n}`,
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: owner,
        ownerUsername: `zzdono${n}`,
        status: 'approved',
        ...extra,
      })) as unknown as { _id: Types.ObjectId };
      return String(p._id);
    };
    const xpOf = async (id: string) =>
      (await Player.findById(id).lean<{ experience: { current: number } }>())!
        .experience.current;
    const eventsOf = (playerId: string) =>
      Event.find({ playerId, reason: /^Aventura:/ }).lean();
    const raw = (topic: number) =>
      Adventure.findOne({ forumTopicId: topic }).lean();
    const remember = async (topic: number) => {
      const doc = await raw(topic);
      if (doc) seenAdventureIds.add(String(doc._id));
      return doc;
    };
    /** Creates through the admin service and remembers the id. */
    const mkAdv = async (topic: number, nar = IDS.n1, title?: string) => {
      const view = await svc.createAdventureAdmin(
        { topic, narratorForumUserId: nar, ...(title ? { title } : {}) },
        admin
      );
      await remember(topic);
      return view;
    };
    interface IPart {
      playerId: string;
      xpStatus?: 'granted' | 'failed' | 'pending';
      xpAwarded?: number;
      xpPendingSince?: Date;
      lootStatus?: 'granted' | 'failed' | 'pending';
    }
    /** Writes an adventure straight to the database (controlled dates/xp). */
    const direct = async (o: {
      topic: number;
      narrator?: number;
      narratorUsername?: string;
      title?: string;
      status?: 'active' | 'finished';
      participants?: IPart[];
      createdAt?: Date;
      updatedAt?: Date;
      finishedAt?: Date;
    }) => {
      const doc = await Adventure.create({
        forumTopicId: o.topic,
        ...(o.title ? { topicTitle: o.title } : {}),
        narratorForumUserId: o.narrator ?? IDS.n2,
        narratorUsername: o.narratorUsername ?? 'zz-advadm-n2',
        status: o.status ?? 'active',
        ...(o.finishedAt ? { finishedAt: o.finishedAt } : {}),
        participants: (o.participants ?? []).map((p) => ({
          ...p,
          addedAt: new Date(),
          addedByForumUserId: IDS.admin,
        })),
      });
      seenAdventureIds.add(String(doc._id));
      // Timestamps are managed by mongoose: bypass it to fix the dates.
      if (o.createdAt || o.updatedAt) {
        await Adventure.collection.updateOne(
          { _id: doc._id },
          {
            $set: {
              ...(o.createdAt ? { createdAt: o.createdAt } : {}),
              ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
            },
          }
        );
      }
      return String(doc._id);
    };
    const logsOf = (topic: number, action?: AdventureLogAction) =>
      Log.find({ forumTopicId: topic, ...(action ? { action } : {}) }).lean();

    // ── Guards ──────────────────────────────────────────
    await test('guards: non-admin and anonymous are refused (403)', async () => {
      const calls: [string, () => Promise<unknown>][] = [
        ['list', () => svc.listAdventures({}, narrator)],
        ['get', () => svc.getAdventureAdmin(T(1), narrator)],
        ['narrators', () => svc.listNarratorOptions(narrator)],
        ['preview', () => svc.previewTopicTitle(T(1), narrator)],
        [
          'create',
          () =>
            svc.createAdventureAdmin(
              { topic: T(1), narratorForumUserId: IDS.n1 },
              narrator
            ),
        ],
        [
          'update',
          () => svc.updateAdventureAdmin(T(1), { title: 'x' }, narrator),
        ],
        ['delete', () => svc.deleteAdventureAdmin(T(1), T(1), narrator)],
        ['candidates', () => svc.listCandidatesAdmin(T(1), narrator)],
        ['add', () => svc.addParticipantAdmin(T(1), 'a'.repeat(24), narrator)],
        [
          'remove',
          () => svc.removeParticipantAdmin(T(1), 'a'.repeat(24), narrator),
        ],
        ['reopen', () => svc.reopenAdventureAdmin(T(1), narrator)],
        ['retry', () => svc.retryXpAdmin(T(1), narrator)],
      ];
      for (const [label, fn] of calls) {
        await reject(fn, 403, `narrator ${label}`);
      }
      await reject(() => svc.listAdventures({}, null), 403, 'null list');
      await reject(
        () => svc.deleteAdventureAdmin(T(1), T(1), null),
        403,
        'null'
      );
      await reject(
        () =>
          svc.listAdventures(
            {},
            {
              role: 'viewer',
            }
          ),
        403,
        'viewer'
      );
    });

    await test('guards: admin without forumUserId reads but cannot write', async () => {
      await mkAdv(T(300), IDS.n1, 'Leitura');
      assert.ok(await svc.listAdventures({ q: String(T(300)) }, unlinkedAdmin));
      assert.equal(
        (await svc.getAdventureAdmin(T(300), unlinkedAdmin)).forumTopicId,
        T(300)
      );
      assert.ok((await svc.listNarratorOptions(unlinkedAdmin)).length >= 3);
      assert.equal(
        (await svc.previewTopicTitle(T(300), unlinkedAdmin)).exists,
        true
      );
      const writes: [string, () => Promise<unknown>][] = [
        [
          'create',
          () =>
            svc.createAdventureAdmin(
              { topic: T(301), narratorForumUserId: IDS.n1 },
              unlinkedAdmin
            ),
        ],
        [
          'update',
          () => svc.updateAdventureAdmin(T(300), { title: 'x' }, unlinkedAdmin),
        ],
        [
          'delete',
          () => svc.deleteAdventureAdmin(T(300), T(300), unlinkedAdmin),
        ],
        ['candidates', () => svc.listCandidatesAdmin(T(300), unlinkedAdmin)],
        [
          'add',
          () => svc.addParticipantAdmin(T(300), 'a'.repeat(24), unlinkedAdmin),
        ],
        [
          'remove',
          () =>
            svc.removeParticipantAdmin(T(300), 'a'.repeat(24), unlinkedAdmin),
        ],
        ['reopen', () => svc.reopenAdventureAdmin(T(300), unlinkedAdmin)],
        ['retry', () => svc.retryXpAdmin(T(300), unlinkedAdmin)],
      ];
      for (const [label, fn] of writes) {
        await reject(fn, 403, `unlinked ${label}`);
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(301) }), 0);
      assert.equal((await raw(T(300)))!.topicTitle, 'Leitura', 'untouched');
    });

    await test('narrator options: only narrators/admins, unlinked flagged', async () => {
      const options = await svc.listNarratorOptions(admin);
      const mine = options.filter((o) => o.username.startsWith('zz-advadm-'));
      assert.deepEqual(
        mine.map((o) => o.username),
        ['zz-advadm-admin', 'zz-advadm-n1', 'zz-advadm-n2', 'zz-advadm-nolink']
      );
      assert.equal(
        mine.find((o) => o.username === 'zz-advadm-nolink')!.linked,
        false
      );
      assert.equal(
        mine.find((o) => o.username === 'zz-advadm-nolink')!.forumUserId,
        null
      );
      assert.equal(
        mine.find((o) => o.username === 'zz-advadm-n1')!.forumUserId,
        IDS.n1
      );
      assert.ok(options.every((o) => ['admin', 'narrator'].includes(o.role)));
    });

    // ── Create ──────────────────────────────────────────
    await test('create: title read from the forum', async () => {
      forum.set(T(1), 'O Vale &amp; a Torre');
      const view = await svc.createAdventureAdmin(
        { topic: T(1), narratorForumUserId: IDS.n1 },
        admin
      );
      await remember(T(1));
      assert.equal(view.topicTitle, 'O Vale & a Torre');
      assert.equal(view.status, 'active');
      assert.equal(view.narrator.forumUserId, IDS.n1);
      assert.equal(view.narrator.username, 'zz-advadm-n1');
      assert.equal(view.narrator.linked, true);
      assert.equal(view.participants.length, 0);
      assert.equal(view.deleteBlocker, null);
      assert.equal(view.canReopen, false);
      assert.equal(view.topicUrl, `${origin}/t${T(1)}-`);
    });

    await test('create: a typed title wins over the forum one', async () => {
      forum.set(T(2), 'Título do fórum');
      const view = await mkAdv(T(2), IDS.n1, '  Meu   título  ');
      assert.equal(view.topicTitle, 'Meu título');
      forum.set(T(302), 'Do fórum');
      const blank = await svc.createAdventureAdmin(
        { topic: T(302), title: '   ', narratorForumUserId: IDS.n1 },
        admin
      );
      await remember(T(302));
      assert.equal(
        blank.topicTitle,
        'Do fórum',
        'blank typed title: forum one'
      );
    });

    await test('create: forum down creates untitled; topic as URL works', async () => {
      const view = await svc.createAdventureAdmin(
        { topic: `${origin}/t${T(3)}p15-um-slug`, narratorForumUserId: IDS.n1 },
        admin
      );
      await remember(T(3));
      assert.equal(view.forumTopicId, T(3));
      assert.equal(view.topicTitle, undefined);
      assert.equal((await raw(T(3)))!.topicTitle, undefined);
    });

    await test('create: forum 404 refuses and writes nothing', async () => {
      forum.set(T(4), '404');
      await reject(
        () =>
          svc.createAdventureAdmin(
            { topic: T(4), narratorForumUserId: IDS.n1 },
            admin
          ),
        404,
        '404'
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(4) }), 0);
      assert.equal((await logsOf(T(4))).length, 0);
    });

    await test('create: duplicate topic is 409 with the existing one', async () => {
      await assert.rejects(
        () =>
          svc.createAdventureAdmin(
            { topic: T(1), narratorForumUserId: IDS.n2 },
            admin
          ),
        (e: {
          status?: number;
          data?: {
            existing?: {
              forumTopicId: number;
              topicTitle?: string;
              narratorUsername: string;
            };
          };
        }) =>
          e.status === 409 &&
          e.data?.existing?.forumTopicId === T(1) &&
          e.data.existing.topicTitle === 'O Vale & a Torre' &&
          e.data.existing.narratorUsername === 'zz-advadm-n1'
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(1) }), 1);
    });

    await test('create: parallel creates leave one document and one 201', async () => {
      forum.set(T(5), 'Corrida');
      const results = await Promise.allSettled(
        [1, 2, 3].map(() =>
          svc.createAdventureAdmin(
            { topic: T(5), narratorForumUserId: IDS.n1 },
            admin
          )
        )
      );
      await remember(T(5));
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      for (const r of results) {
        if (r.status === 'rejected') assert.equal(r.reason.status, 409);
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(5) }), 1);
      assert.equal((await logsOf(T(5), 'create')).length, 1);
    });

    await test('create: narrator and topic validation', async () => {
      const mk = (topic: unknown, narratorForumUserId: unknown) =>
        svc.createAdventureAdmin(
          { topic, narratorForumUserId: narratorForumUserId as number },
          admin
        );
      await reject(() => mk(T(6), IDS.ghost), 404, 'no such narrator');
      await reject(() => mk(T(6), undefined), 404, 'no narrator');
      await reject(() => mk(T(6), '987651002'), 404, 'narrator as string');
      await reject(() => mk(T(6), NaN), 404, 'NaN narrator');
      await reject(() => mk(T(6), IDS.viewer), 400, 'viewer narrator');
      for (const bad of [
        'lixo',
        '',
        0,
        -5,
        1.5,
        '1e5',
        '0123',
        1234567890,
        null,
        undefined,
        {},
        'https://example.com/t123-x',
        `${origin}/forum/t123`,
      ]) {
        await reject(() => mk(bad, IDS.n1), 400, `topic ${String(bad)}`);
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(6) }), 0);
    });

    await test('create: log entry has who and what', async () => {
      const [entry] = await logsOf(T(1), 'create');
      assert.equal(entry.via, 'app');
      assert.equal(entry.byUsername, admin.username);
      assert.equal(entry.byForumUserId, admin.forumUserId);
      assert.deepEqual(entry.changes!.map((c) => c.field).sort(), [
        'narrator',
        'topicTitle',
      ]);
    });

    // ── Preview ─────────────────────────────────────────
    await test('previewTopicTitle: exists / 404 / network failure / existing', async () => {
      forum.set(T(10), 'Preview Title');
      forum.set(T(11), '404');
      const ok = await svc.previewTopicTitle(T(10), admin);
      assert.deepEqual(ok, {
        forumTopicId: T(10),
        title: 'Preview Title',
        exists: true,
      });
      const gone = await svc.previewTopicTitle(`${origin}/t${T(11)}-x`, admin);
      assert.deepEqual(gone, {
        forumTopicId: T(11),
        title: null,
        exists: false,
      });
      const down = await svc.previewTopicTitle(T(12), admin); // not in the map
      assert.deepEqual(down, {
        forumTopicId: T(12),
        title: null,
        exists: true,
      });
      const dup = await svc.previewTopicTitle(T(1), admin);
      assert.equal(dup.exists, true);
      assert.deepEqual(dup.existingAdventure, {
        forumTopicId: T(1),
        topicTitle: 'O Vale & a Torre',
        narratorUsername: 'zz-advadm-n1',
      });
      // An existing adventure whose topic is gone from the forum still shows.
      forum.set(T(1), '404');
      const both = await svc.previewTopicTitle(T(1), admin);
      forum.delete(T(1));
      assert.equal(both.exists, false);
      assert.equal(both.existingAdventure?.forumTopicId, T(1));
      await reject(() => svc.previewTopicTitle('lixo', admin), 400, 'bad ref');
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(10) }), 0);
    });

    // ── List ────────────────────────────────────────────
    const day = 24 * 3600 * 1000;
    const t0 = Date.now() - 60 * day;
    const at = (d: number) => new Date(t0 + d * day);
    const L: Record<string, string> = {};
    const lsheet: string[] = [];
    await test('list: fixtures', async () => {
      for (const [i, name] of [
        'Zeta',
        'Eta',
        'Teta',
        'Iota',
        'Unico',
        'Kappa',
      ].entries()) {
        lsheet.push(
          await sheet({
            name: `zz-advadm-test ${name}`,
            ...(i === 0
              ? {
                  image: 'https://example.test/z.png',
                  icon: 'https://example.test/zi.png',
                }
              : {}),
          })
        );
      }
      L.a = await direct({
        topic: T(20),
        title: 'zzadv Alfa',
        createdAt: at(1),
        updatedAt: at(13),
      });
      L.b = await direct({
        topic: T(21),
        title: 'zzadv Beta',
        status: 'finished',
        finishedAt: at(5),
        createdAt: at(2),
        updatedAt: at(11),
        participants: [
          { playerId: lsheet[0], xpStatus: 'granted', xpAwarded: 100 },
          { playerId: lsheet[1], xpStatus: 'granted', xpAwarded: 50 },
          { playerId: lsheet[2], xpStatus: 'failed', xpAwarded: 70 },
          {
            playerId: lsheet[3],
            xpStatus: 'pending',
            xpAwarded: 20,
            xpPendingSince: new Date(),
          },
        ],
      });
      L.c = await direct({
        topic: T(22),
        title: 'zzadv Gama',
        status: 'finished',
        finishedAt: at(9),
        createdAt: at(3),
        updatedAt: at(14),
        participants: [
          { playerId: lsheet[5], xpStatus: 'granted', xpAwarded: 30 },
        ],
      });
      L.d = await direct({
        topic: T(23),
        createdAt: at(4),
        updatedAt: at(12),
        participants: [{ playerId: lsheet[4] }],
      });
      L.e = await direct({
        topic: T(24),
        narrator: IDS.n1,
        narratorUsername: 'zz-advadm-n1',
        title: 'zzadv Delta',
        createdAt: at(6),
        updatedAt: at(15),
      });
    });
    const topicsOf = (r: { items: { forumTopicId: number }[] }) =>
      r.items.map((i) => i.forumTopicId);
    const mineN2 = { narrator: IDS.n2, sort: 'topic' };

    await test('list: status / narrator filters', async () => {
      assert.deepEqual(topicsOf(await svc.listAdventures(mineN2, admin)), [
        T(20),
        T(21),
        T(22),
        T(23),
      ]);
      assert.deepEqual(
        topicsOf(
          await svc.listAdventures({ ...mineN2, status: 'active' }, admin)
        ),
        [T(20), T(23)]
      );
      assert.deepEqual(
        topicsOf(
          await svc.listAdventures({ ...mineN2, status: 'finished' }, admin)
        ),
        [T(21), T(22)]
      );
      assert.equal(
        (await svc.listAdventures({ ...mineN2, status: 'all' }, admin)).total,
        4
      );
      assert.equal(
        (await svc.listAdventures({ ...mineN2, status: 'bogus' }, admin)).total,
        4,
        'unknown status ignored'
      );
      assert.deepEqual(
        topicsOf(
          await svc.listAdventures(
            { narrator: String(IDS.n1), q: 'zzadv Delta' },
            admin
          )
        ),
        [T(24)]
      );
      assert.equal(
        (await svc.listAdventures({ narrator: IDS.ghost }, admin)).total,
        0
      );
    });

    await test('list: xp filters', async () => {
      assert.deepEqual(
        topicsOf(await svc.listAdventures({ ...mineN2, xp: 'failed' }, admin)),
        [T(21)]
      );
      assert.deepEqual(
        topicsOf(await svc.listAdventures({ ...mineN2, xp: 'pending' }, admin)),
        [T(21)]
      );
      assert.deepEqual(
        topicsOf(await svc.listAdventures({ ...mineN2, xp: 'none' }, admin)),
        [T(20)]
      );
    });

    await test('list: search by title, topic number, sheet name, narrator', async () => {
      const q = (text: string, extra: Record<string, unknown> = {}) =>
        svc.listAdventures({ q: text, ...extra }, admin);
      assert.deepEqual(topicsOf(await q('zzadv beta')), [T(21)]);
      assert.deepEqual(topicsOf(await q('  ZZADV BETA  ')), [T(21)]);
      assert.deepEqual(topicsOf(await q(String(T(22)))), [T(22)]);
      assert.deepEqual(topicsOf(await q('zz-advadm-test Unico')), [T(23)]);
      assert.deepEqual(
        topicsOf(await q('test unico')),
        [T(23)],
        'partial, any case'
      );
      assert.deepEqual(topicsOf(await q('advadm-test Zeta')), [T(21)]);
      assert.equal(
        (await q('zz-advadm-n2', { sort: 'topic' })).total,
        4,
        'narrator name'
      );
      assert.equal((await q('(.*')).total, 0, 'regex chars are literal');
      assert.equal((await q('zz-advadm-nao-existe')).total, 0);
      assert.equal(
        (await q(String(T(21)), { status: 'active' })).total,
        0,
        'q combines with the filters'
      );
      // A sheet found by name only counts for the adventures it is in.
      assert.deepEqual(topicsOf(await q('advadm-test Kappa')), [T(22)]);
    });

    await test('list: sort orders', async () => {
      const s = async (sort: string) =>
        topicsOf(await svc.listAdventures({ narrator: IDS.n2, sort }, admin));
      assert.deepEqual(await s('topic'), [T(20), T(21), T(22), T(23)]);
      assert.deepEqual(await s('-topic'), [T(23), T(22), T(21), T(20)]);
      assert.deepEqual(await s('created'), [T(20), T(21), T(22), T(23)]);
      assert.deepEqual(await s('-created'), [T(23), T(22), T(21), T(20)]);
      assert.deepEqual(await s('updated'), [T(21), T(23), T(20), T(22)]);
      assert.deepEqual(await s('-updated'), [T(22), T(20), T(23), T(21)]);
      assert.deepEqual((await s('-finished')).slice(0, 2), [T(22), T(21)]);
      assert.deepEqual((await s('finished')).slice(2), [T(21), T(22)]);
      // Untitled first, then alphabetical.
      assert.deepEqual(await s('title'), [T(23), T(20), T(21), T(22)]);
      assert.deepEqual((await s('-title')).slice(0, 3), [T(22), T(21), T(20)]);
      assert.deepEqual(await s('bogus'), await s('-created'), 'default order');
      assert.deepEqual(
        topicsOf(await svc.listAdventures({ narrator: IDS.n2 }, admin)),
        await s('-created')
      );
      assert.deepEqual(await s('__proto__'), await s('-created'));
    });

    await test('list: pagination, total and limit cap', async () => {
      const page = (p: unknown, limit: unknown) =>
        svc.listAdventures(
          { narrator: IDS.n2, sort: 'topic', page: p, limit },
          admin
        );
      const p1 = await page(1, 2);
      const p2 = await page('2', '2');
      const p3 = await page(3, 2);
      assert.deepEqual(topicsOf(p1), [T(20), T(21)]);
      assert.deepEqual(topicsOf(p2), [T(22), T(23)]);
      assert.deepEqual(topicsOf(p3), []);
      for (const [r, pg] of [
        [p1, 1],
        [p2, 2],
        [p3, 3],
      ] as const) {
        assert.equal(r.total, 4, 'total ignores paging');
        assert.equal(r.page, pg);
        assert.equal(r.limit, 2);
      }
      assert.equal((await page(1, 100000)).limit, 100, 'capped');
      assert.equal((await page(1, 0)).limit, 50, 'default');
      assert.equal((await page('abc', 'x')).limit, 50);
      assert.equal((await page(-3, 2)).page, 1);
      assert.equal((await page(undefined, undefined)).page, 1);
      assert.equal((await page(1, 1)).items.length, 1);
      assert.equal(
        (await svc.listAdventures(null as never, admin)).page,
        1,
        'null input does not throw'
      );
    });

    await test('list: summary shape, portraits (max 3) and xp counts', async () => {
      const r = await svc.listAdventures(mineN2, admin);
      const by = (t: number) => r.items.find((i) => i.forumTopicId === t)!;
      const b = by(T(21));
      assert.equal(b.participantCount, 4);
      assert.deepEqual(b.xp, { granted: 2, failed: 1, pending: 1 });
      assert.equal(b.xpGrantedTotal, 150, 'only granted counts');
      assert.equal(b.status, 'finished');
      assert.equal(b.finishedAt, at(5).toISOString());
      assert.equal(b.topicTitle, 'zzadv Beta');
      assert.equal(b.narrator.username, 'zz-advadm-n2');
      assert.equal(b.topicUrl, `${origin}/t${T(21)}-`);
      assert.deepEqual(
        b.portraits.map((p) => p.playerId),
        lsheet.slice(0, 3),
        'first three, in order'
      );
      assert.equal(b.portraits[0].image, 'https://example.test/z.png');
      assert.equal(b.portraits[0].icon, 'https://example.test/zi.png');
      assert.equal(b.portraits[1].image, undefined);
      assert.equal(b.portraits[0].name, 'zz-advadm-test Zeta');
      assert.deepEqual(by(T(20)).portraits, []);
      assert.equal(by(T(20)).finishedAt, undefined);
      assert.equal(by(T(20)).topicTitle, 'zzadv Alfa');
      assert.equal(by(T(23)).topicTitle, undefined);
      assert.deepEqual(by(T(23)).xp, { granted: 0, failed: 0, pending: 0 });
      assert.equal(by(T(23)).participantCount, 1);
      assert.equal(by(T(22)).xpGrantedTotal, 30);
    });

    await test('list: loads at most three sheets per adventure', async () => {
      const seen: string[][] = [];
      const orig = Player.find.bind(Player);
      (Player as unknown as { find: unknown }).find = (...args: unknown[]) => {
        const f = args[0] as { _id?: { $in?: unknown[] } } | undefined;
        if (f?._id?.$in) seen.push(f._id.$in.map(String));
        return (orig as (...a: unknown[]) => unknown)(...args);
      };
      try {
        await svc.listAdventures(mineN2, admin);
      } finally {
        (Player as unknown as { find: unknown }).find = orig;
      }
      assert.equal(seen.length, 1, 'one sheet query for the page');
      // T21 has 4 participants (3 portraits), T22 and T23 one each.
      assert.equal(seen[0].length, 3 + 1 + 1);
      assert.ok(!seen[0].includes(lsheet[3]), '4th participant not loaded');
    });

    await test('list: header counts follow the whole collection, not the filter', async () => {
      const narrow = await svc.listAdventures(
        { narrator: IDS.n2, status: 'finished' },
        admin
      );
      const wide = await svc.listAdventures({}, admin);
      assert.deepEqual(narrow.counts, wide.counts);
      assert.equal(
        wide.counts.active,
        await Adventure.countDocuments({ status: 'active' })
      );
      assert.equal(
        wide.counts.finished,
        await Adventure.countDocuments({ status: 'finished' })
      );
      assert.equal(
        wide.counts.xpPending,
        await Adventure.countDocuments({
          $or: [
            { 'participants.xpStatus': 'pending' },
            { 'participants.lootStatus': 'pending' },
          ],
        })
      );
      assert.equal(
        wide.counts.xpFailed,
        await Adventure.countDocuments({
          $or: [
            { 'participants.xpStatus': 'failed' },
            { 'participants.lootStatus': 'failed' },
          ],
        })
      );
      assert.ok(wide.counts.xpPending >= 1 && wide.counts.xpFailed >= 1);
      assert.ok(wide.total >= 5);
    });

    // ── Update ──────────────────────────────────────────
    await test('update: title, refresh, removal and conflicts', async () => {
      forum.set(T(30), 'Forum Title');
      await mkAdv(T(30), IDS.n1, 'Original');
      const v0 = await svc.getAdventureAdmin(T(30), admin);

      const renamed = await svc.updateAdventureAdmin(
        T(30),
        { title: '  Novo   Título ', expectedUpdatedAt: v0.updatedAt },
        admin
      );
      assert.equal(renamed.topicTitle, 'Novo Título');
      assert.notEqual(renamed.updatedAt, v0.updatedAt, 'version moves');

      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(30),
            { title: 'Velho', expectedUpdatedAt: v0.updatedAt },
            admin
          ),
        409,
        'stale expectedUpdatedAt'
      );
      assert.equal((await raw(T(30)))!.topicTitle, 'Novo Título');
      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(30),
            { title: 'x', expectedUpdatedAt: 'garbage' },
            admin
          ),
        409,
        'unparsable expectedUpdatedAt'
      );

      await reject(
        () => svc.updateAdventureAdmin(T(30), {}, admin),
        400,
        'empty'
      );
      await reject(
        () => svc.updateAdventureAdmin(T(30), { title: 'Novo Título' }, admin),
        400,
        'same title'
      );
      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(30),
            { narratorForumUserId: IDS.n1 },
            admin
          ),
        400,
        'same narrator'
      );
      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(30),
            { title: 'x', refreshTitle: true },
            admin
          ),
        400,
        'title + refresh'
      );
      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(30),
            { title: null, refreshTitle: true },
            admin
          ),
        400,
        'null title + refresh'
      );
      await reject(
        () =>
          svc.updateAdventureAdmin(
            T(999),
            { title: 'x', refreshTitle: true },
            admin
          ),
        400,
        'both, before looking the adventure up'
      );
      await reject(
        () => svc.updateAdventureAdmin(T(999), { title: 'x' }, admin),
        404,
        '404'
      );

      const refreshed = await svc.updateAdventureAdmin(
        T(30),
        { refreshTitle: true },
        admin
      );
      assert.equal(refreshed.topicTitle, 'Forum Title');
      await reject(
        () => svc.updateAdventureAdmin(T(30), { refreshTitle: true }, admin),
        400,
        'refresh with the same title: nothing to change'
      );

      forum.set(T(30), 'down');
      await reject(
        () => svc.updateAdventureAdmin(T(30), { refreshTitle: true }, admin),
        502,
        'forum down'
      );
      forum.set(T(30), '404');
      await reject(
        () => svc.updateAdventureAdmin(T(30), { refreshTitle: true }, admin),
        404,
        'forum 404 on refresh'
      );
      assert.equal((await raw(T(30)))!.topicTitle, 'Forum Title', 'kept');

      const cleared = await svc.updateAdventureAdmin(
        T(30),
        { title: null },
        admin
      );
      assert.equal(cleared.topicTitle, undefined);
      assert.equal('topicTitle' in (await raw(T(30)))!, false, 'field is gone');
      await svc.updateAdventureAdmin(T(30), { title: 'De novo' }, admin);
      const blank = await svc.updateAdventureAdmin(
        T(30),
        { title: '   ' },
        admin
      );
      assert.equal(blank.topicTitle, undefined, 'blank removes too');
      // Refresh on an adventure that has no title yet reads one.
      forum.set(T(30), 'Forum Title');
      assert.equal(
        (await svc.updateAdventureAdmin(T(30), { refreshTitle: true }, admin))
          .topicTitle,
        'Forum Title'
      );

      const [entry] = await Log.find({ forumTopicId: T(30), action: 'update' })
        .sort({ at: 1 })
        .limit(1)
        .lean();
      assert.deepEqual(entry.changes, [
        { field: 'topicTitle', before: 'Original', after: 'Novo Título' },
      ]);
    });

    await test('update: narrator rules', async () => {
      await mkAdv(T(31), IDS.n1, 'Troca');
      const upd = (nar: unknown) =>
        svc.updateAdventureAdmin(
          T(31),
          { narratorForumUserId: nar as number },
          admin
        );
      await reject(() => upd(IDS.ghost), 404, 'unknown');
      await reject(() => upd(IDS.viewer), 400, 'viewer');
      await reject(() => upd('987651003'), 404, 'string id');
      const moved = await upd(IDS.n2);
      assert.equal(moved.narrator.forumUserId, IDS.n2);
      assert.equal(moved.narrator.username, 'zz-advadm-n2');
      assert.equal(moved.topicTitle, 'Troca', 'title untouched');
      const [entry] = await logsOf(T(31), 'update');
      assert.deepEqual(entry.changes, [
        { field: 'narrator', before: 'zz-advadm-n1', after: 'zz-advadm-n2' },
      ]);

      // Title and narrator together: one entry, two changes.
      const both = await svc.updateAdventureAdmin(
        T(31),
        { title: 'Dois', narratorForumUserId: IDS.n1 },
        admin
      );
      assert.equal(both.narrator.username, 'zz-advadm-n1');
      assert.equal(both.topicTitle, 'Dois');
      assert.equal((await logsOf(T(31), 'update')).length, 2);

      // The new narrator owns a participant sheet: refused, nothing changes.
      const owned = await sheet({}, IDS.n2);
      const other = await sheet();
      await svc.addParticipantAdmin(T(31), owned, admin);
      await svc.addParticipantAdmin(T(31), other, admin);
      await assert.rejects(
        () => upd(IDS.n2),
        (e: { status?: number; message: string }) =>
          e.status === 409 && e.message.includes('zz-advadm-test')
      );
      assert.equal((await raw(T(31)))!.narratorForumUserId, IDS.n1);
      await svc.removeParticipantAdmin(T(31), owned, admin);
      assert.equal((await upd(IDS.n2)).narrator.forumUserId, IDS.n2);
    });

    await test('update: narrator of a finished adventure may change', async () => {
      const p = await sheet();
      await direct({
        topic: T(32),
        narrator: IDS.n1,
        narratorUsername: 'zz-advadm-n1',
        status: 'finished',
        finishedAt: new Date(),
        participants: [{ playerId: p, xpStatus: 'granted', xpAwarded: 5 }],
      });
      const v = await svc.updateAdventureAdmin(
        T(32),
        { narratorForumUserId: IDS.n2 },
        admin
      );
      assert.equal(v.status, 'finished');
      assert.equal(v.narrator.forumUserId, IDS.n2);
      assert.equal(v.participants[0].xpStatus, 'granted', 'xp untouched');
      assert.equal((await raw(T(32)))!.narratorUsername, 'zz-advadm-n2');
    });

    await test('update: concurrent edits with the same version, one wins', async () => {
      await mkAdv(T(33), IDS.n1, 'Base');
      const v = await svc.getAdventureAdmin(T(33), admin);
      const results = await Promise.allSettled(
        ['A', 'B', 'C'].map((title) =>
          svc.updateAdventureAdmin(
            T(33),
            { title, expectedUpdatedAt: v.updatedAt },
            admin
          )
        )
      );
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      for (const r of results) {
        if (r.status === 'rejected') assert.equal(r.reason.status, 409);
      }
      assert.equal((await logsOf(T(33), 'update')).length, 1);
    });

    // ── Delete ──────────────────────────────────────────
    await test('delete: wrong confirmation is 400 and keeps the adventure', async () => {
      await mkAdv(T(40), IDS.n1, 'Confirma');
      // With a group the typed number is required.
      await svc.addParticipantAdmin(T(40), await sheet(), admin);
      for (const bad of [
        5,
        T(41),
        String(T(41)),
        '',
        null,
        undefined,
        'abc',
        `${T(40)}x`,
        `0${T(40)}`,
        [T(40)],
        true,
      ]) {
        await reject(
          () => svc.deleteAdventureAdmin(T(40), bad, admin),
          400,
          `confirm ${String(bad)}`
        );
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(40) }), 1);
      assert.equal((await logsOf(T(40), 'delete')).length, 0);
      await reject(
        () => svc.deleteAdventureAdmin(T(998), T(998), admin),
        404,
        'not found'
      );
      // The number may come typed as text.
      assert.deepEqual(
        await svc.deleteAdventureAdmin(T(40), String(T(40)), admin),
        {
          deleted: true,
          forumTopicId: T(40),
        }
      );
    });

    await test('delete: active with participants frees the sheet for another adventure', async () => {
      await mkAdv(T(41), IDS.n1, 'Apagar');
      await mkAdv(T(42), IDS.n2, 'Outra');
      const p = await sheet();
      await svc.addParticipantAdmin(T(41), p, admin);
      await reject(
        () => svc.addParticipantAdmin(T(42), p, admin),
        409,
        'in use'
      );
      await svc.deleteAdventureAdmin(T(41), T(41), admin);
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(41) }), 0);
      const v = await svc.addParticipantAdmin(T(42), p, admin);
      assert.equal(v.participants[0].playerId, p);
      assert.ok(await Player.exists({ _id: p }), 'sheet survives');
      assert.equal(await xpOf(p), 0);
      // The topic can host a brand new adventure afterwards.
      forum.set(T(41), 'Renasce');
      const again = await mkAdv(T(41), IDS.n2);
      assert.equal(again.participants.length, 0);
      assert.equal(again.topicTitle, 'Renasce');
    });

    await test('delete: active and empty needs no confirmation; anything else still does', async () => {
      await mkAdv(T(120), IDS.n1, 'Vazia');
      assert.deepEqual(
        await svc.deleteAdventureAdmin(T(120), undefined, admin),
        { deleted: true, forumTopicId: T(120) }
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(120) }), 0);
      assert.equal((await logsOf(T(120), 'delete')).length, 1);

      // Active with a group: undefined confirm is refused and nothing is lost.
      await mkAdv(T(121), IDS.n1, 'Com grupo');
      await svc.addParticipantAdmin(T(121), await sheet(), admin);
      await reject(
        () => svc.deleteAdventureAdmin(T(121), undefined, admin),
        400,
        'group without confirm'
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(121) }), 1);

      // Finished (even empty): confirm is required.
      await mkAdv(T(122), IDS.n1, 'Finalizada vazia');
      await Adventure.updateOne(
        { forumTopicId: T(122) },
        { $set: { status: 'finished', finishedAt: new Date() } }
      );
      await reject(
        () => svc.deleteAdventureAdmin(T(122), undefined, admin),
        400,
        'finished without confirm'
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(122) }), 1);
      await svc.deleteAdventureAdmin(T(122), T(122), admin);
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(122) }), 0);
    });

    await test('delete: finished adventure keeps the xp, the events and the sheets', async () => {
      await mkAdv(T(43), IDS.n1, 'Concluída');
      const a = await sheet();
      const b = await sheet();
      await svc.addParticipantAdmin(T(43), a, admin);
      await svc.addParticipantAdmin(T(43), b, admin);
      const summary = await base.finishAdventure(T(43), admin, {
        ledgerSeal: '',
        xpAll: 120,
        overrides: { [b]: 45 },
      });
      assert.equal(summary.failed, 0);
      const advId = String((await raw(T(43)))!._id);
      const evBefore = await Event.find({ adventureId: advId }).lean();
      assert.equal(evBefore.length, 2);
      const view = await svc.getAdventureAdmin(T(43), admin);
      assert.equal(view.deleteBlocker, null, 'all granted: deletable');
      assert.equal(view.canReopen, true);

      await svc.deleteAdventureAdmin(T(43), T(43), admin);

      assert.equal(await Adventure.countDocuments({ forumTopicId: T(43) }), 0);
      assert.equal(await xpOf(a), 120);
      assert.equal(await xpOf(b), 45);
      const evAfter = await Event.find({ adventureId: advId }).lean();
      assert.deepEqual(
        evAfter.map((e) => String(e._id)).sort(),
        evBefore.map((e) => String(e._id)).sort(),
        'same events'
      );
      assert.ok(
        evAfter.every((e) => String(e.adventureId) === advId),
        'orphan id kept'
      );
      assert.equal((await eventsOf(a)).length, 1);
      // Log keeps the full snapshot.
      const entry = (await Log.findOne({
        forumTopicId: T(43),
        action: 'delete',
      }).lean())!;
      const snap = entry.snapshot as {
        forumTopicId: number;
        topicTitle: string;
        status: string;
        participants: {
          playerId: string;
          xpStatus: string;
          xpAwarded: number;
        }[];
      };
      assert.equal(snap.forumTopicId, T(43));
      assert.equal(snap.topicTitle, 'Concluída');
      assert.equal(snap.status, 'finished');
      assert.equal(snap.participants.length, 2);
      assert.deepEqual(
        snap.participants
          .map((p) => [p.playerId, p.xpStatus, p.xpAwarded])
          .sort(),
        [
          [a, 'granted', 120],
          [b, 'granted', 45],
        ].sort()
      );
      assert.equal(String(entry.adventureId), advId);
    });

    await test('delete: pending xp (fresh or stale) blocks with 409 and keeps everything', async () => {
      const fresh = await sheet();
      const stale = await sheet();
      await direct({
        topic: T(44),
        status: 'finished',
        finishedAt: new Date(),
        participants: [
          {
            playerId: fresh,
            xpStatus: 'pending',
            xpAwarded: 5,
            xpPendingSince: new Date(),
          },
        ],
      });
      await direct({
        topic: T(45),
        status: 'finished',
        finishedAt: new Date(),
        participants: [
          {
            playerId: stale,
            xpStatus: 'pending',
            xpAwarded: 5,
            xpPendingSince: new Date(Date.now() - 10 * 60000),
          },
        ],
      });
      for (const [topic, hint] of [
        [T(44), 'em andamento'],
        [T(45), 'Reenviar'],
      ] as const) {
        await assert.rejects(
          () => svc.deleteAdventureAdmin(topic, topic, admin),
          (e: { status?: number; message: string }) =>
            e.status === 409 && e.message.includes(hint)
        );
        assert.equal(
          await Adventure.countDocuments({ forumTopicId: topic }),
          1
        );
        assert.equal((await logsOf(topic, 'delete')).length, 0);
        const view = await svc.getAdventureAdmin(topic, admin);
        assert.ok(view.deleteBlocker);
        assert.equal(view.canReopen, false);
        assert.equal(view.hasPendingXp, true);
      }
      // A pending set on the second participant also blocks.
      const g = await sheet();
      await direct({
        topic: T(46),
        status: 'finished',
        finishedAt: new Date(),
        participants: [
          { playerId: g, xpStatus: 'granted', xpAwarded: 1 },
          {
            playerId: await sheet(),
            xpStatus: 'pending',
            xpAwarded: 1,
            xpPendingSince: new Date(),
          },
        ],
      });
      await reject(
        () => svc.deleteAdventureAdmin(T(46), T(46), admin),
        409,
        'mixed'
      );
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(46) }), 1);
    });

    await test('delete: failed xp does not block', async () => {
      const f = await sheet();
      const g = await sheet();
      await direct({
        topic: T(47),
        status: 'finished',
        finishedAt: new Date(),
        participants: [
          { playerId: f, xpStatus: 'failed', xpAwarded: 9 },
          { playerId: g, xpStatus: 'granted', xpAwarded: 9 },
        ],
      });
      const view = await svc.getAdventureAdmin(T(47), admin);
      assert.equal(view.deleteBlocker, null);
      assert.equal(view.hasFailedXp, true);
      await svc.deleteAdventureAdmin(T(47), T(47), admin);
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(47) }), 0);
    });

    await test('delete: the atomic filter loses against a grant that starts right after the read', async () => {
      // A pending that appears between the read and the delete: simulated by
      // wrapping findOneAndDelete so the participant flips just before it runs.
      const p = await sheet();
      await direct({
        topic: T(48),
        status: 'finished',
        finishedAt: new Date(),
        participants: [{ playerId: p, xpStatus: 'granted', xpAwarded: 3 }],
      });
      const orig = Adventure.findOneAndDelete.bind(Adventure);
      (Adventure as unknown as { findOneAndDelete: unknown }).findOneAndDelete =
        (...args: unknown[]) => ({
          lean: async () => {
            await Adventure.updateOne(
              { forumTopicId: T(48) },
              {
                $set: {
                  'participants.0.xpStatus': 'pending',
                  'participants.0.xpPendingSince': new Date(),
                },
              }
            );
            return (
              orig as unknown as (...a: unknown[]) => { lean: () => unknown }
            )(...args).lean();
          },
        });
      try {
        await assert.rejects(
          () => svc.deleteAdventureAdmin(T(48), T(48), admin),
          (e: { status?: number; message: string }) =>
            e.status === 409 && e.message.includes('começou agora')
        );
      } finally {
        (
          Adventure as unknown as { findOneAndDelete: unknown }
        ).findOneAndDelete = orig;
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(48) }), 1);
      assert.equal((await logsOf(T(48), 'delete')).length, 0);
    });

    await test('delete: concurrent deletes: one deletes, the other is 404', async () => {
      await mkAdv(T(49), IDS.n1, 'Dupla');
      const results = await Promise.allSettled([
        svc.deleteAdventureAdmin(T(49), T(49), admin),
        svc.deleteAdventureAdmin(T(49), T(49), admin),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      for (const r of results) {
        if (r.status === 'rejected') assert.equal(r.reason.status, 404);
      }
      assert.equal((await logsOf(T(49), 'delete')).length, 1);
    });

    await test('embed after delete: the public view is null (not started)', async () => {
      assert.equal(await base.getAdventureView(T(43)), null);
      assert.ok(await base.getAdventureView(T(41)), 'recreated one exists');
      assert.equal(await base.getAdventureView(T(40)), null);
      await mkAdv(T(50), IDS.n1, 'Embed');
      assert.ok(await base.getAdventureView(T(50)));
      await svc.deleteAdventureAdmin(T(50), T(50), admin);
      assert.equal(await base.getAdventureView(T(50)), null);
      // A narrator can start it again from the embed.
      const { created } = await base.createAdventure(T(50), narrator);
      await remember(T(50));
      assert.equal(created, true);
    });

    // ── Race: finish vs delete ──────────────────────────
    await test('race: finish and delete at once never lose or duplicate xp', async () => {
      const delays = [0, 0, 1, 3, 6, 10, 16, 25, 40, 60];
      const outcomes: Record<string, number> = {};
      for (const [i, delay] of delays.entries()) {
        const topic = T(60 + i);
        await mkAdv(topic, IDS.n1, `Corrida ${i}`);
        const advId = String((await raw(topic))!._id);
        const pids = [await sheet(), await sheet(), await sheet()];
        for (const p of pids) await svc.addParticipantAdmin(topic, p, admin);

        const [fin, del] = await Promise.allSettled([
          base.finishAdventure(topic, admin, { ledgerSeal: '', xpAll: 10 }),
          new Promise((r) => setTimeout(r, delay)).then(() =>
            svc.deleteAdventureAdmin(topic, topic, admin)
          ),
        ]);

        const events = await Event.find({ adventureId: advId }).lean();
        const perSheet = await Promise.all(pids.map((p) => eventsOf(p)));
        const doc = await raw(topic);
        const key = `${fin.status === 'fulfilled' ? 'finished' : 'finish-refused'}/${del.status === 'fulfilled' ? 'deleted' : 'delete-refused'}`;
        outcomes[key] = (outcomes[key] ?? 0) + 1;

        // No duplicate grants, ever.
        assert.ok(
          perSheet.every((e) => e.length <= 1),
          `${key}: one event per sheet`
        );
        for (const [j, p] of pids.entries()) {
          assert.equal(
            await xpOf(p),
            perSheet[j].length * 10,
            `${key}: xp = events`
          );
        }
        if (del.status === 'fulfilled') {
          assert.equal(doc, null, `${key}: gone`);
          if (fin.status === 'rejected') {
            // The delete went first: the finish found nothing and granted nothing.
            assert.equal(fin.reason.status, 404, key);
            assert.equal(
              events.length,
              0,
              `${key}: no xp for a deleted adventure`
            );
          } else {
            // The finish completed before the delete matched: every grant is
            // done (a pending one would have blocked the delete).
            assert.equal(events.length, 3, `${key}: finished then deleted`);
          }
        } else {
          assert.ok(doc, `${key}: delete refused, adventure remains`);
          assert.equal(del.reason.status, 409, key);
          assert.equal(fin.status, 'fulfilled', key);
          assert.equal(doc.status, 'finished');
          assert.equal(events.length, 3);
          assert.ok(doc.participants.every((x) => x.xpStatus === 'granted'));
        }
        assert.equal(
          (await logsOf(topic, 'delete')).length,
          del.status === 'fulfilled' ? 1 : 0
        );
        if (doc) await svc.deleteAdventureAdmin(topic, topic, admin);
      }
      console.log('       race outcomes:', JSON.stringify(outcomes));
    });

    // ── Reused flows with an admin actor ────────────────
    await test('participants: add/remove with an admin actor, and who may not enter', async () => {
      await mkAdv(T(70), IDS.n1, 'Mesa');
      const p = await sheet();
      const view = await svc.addParticipantAdmin(T(70), p, admin);
      assert.equal(view.participants.length, 1);
      assert.equal(view.participants[0].sheetState, 'ok');
      assert.equal(view.participants[0].addedBy.forumUserId, IDS.admin);
      assert.equal(view.participants[0].addedBy.username, 'zz-advadm-admin');
      assert.equal(
        view.participants[0].sheet!.name,
        (await Player.findById(p).lean<{ name: string }>())!.name
      );
      await reject(
        () => svc.addParticipantAdmin(T(70), p, admin),
        409,
        'duplicate'
      );

      const adminOwn = await sheet({}, IDS.admin);
      await reject(
        () => svc.addParticipantAdmin(T(70), adminOwn, admin),
        403,
        "admin's own sheet"
      );
      const narratorOwn = await sheet({}, IDS.n1);
      await reject(
        () => svc.addParticipantAdmin(T(70), narratorOwn, admin),
        403,
        "narrator's sheet"
      );
      const draft = await sheet({ status: 'draft' });
      await reject(
        () => svc.addParticipantAdmin(T(70), draft, admin),
        409,
        'not approved'
      );
      await reject(
        () => svc.addParticipantAdmin(T(70), 'a'.repeat(24), admin),
        404,
        'unknown'
      );
      await reject(
        () => svc.addParticipantAdmin(T(70), 'nope', admin),
        404,
        'bad id'
      );
      await reject(
        () => svc.addParticipantAdmin(T(999), p, admin),
        404,
        'no adventure'
      );

      const cands = await svc.listCandidatesAdmin(
        T(70),
        admin,
        'zz-advadm-test'
      );
      assert.equal(cands.find((c) => c.player._id === adminOwn)?.state, 'own');
      assert.ok(cands.some((c) => c.player._id === p));
      assert.ok(!cands.some((c) => c.player._id === draft));
      assert.equal(
        cands.find((c) => c.player._id === narratorOwn)?.state,
        'own'
      );
      assert.equal(cands.find((c) => c.player._id === p)?.state, 'inThis');
      const byOwner = await svc.listCandidatesAdmin(T(70), admin, '  ZZDONO ');
      assert.ok(byOwner.length >= 3);
      assert.ok(
        byOwner.every((c) => c.player.name.startsWith('zz-advadm-test'))
      );

      const removed = await svc.removeParticipantAdmin(T(70), p, admin);
      assert.equal(removed.participants.length, 0);
      await reject(
        () => svc.removeParticipantAdmin(T(70), 'nope', admin),
        404,
        'bad id'
      );
      assert.equal((await logsOf(T(70), 'addParticipant')).length, 1);
      assert.equal((await logsOf(T(70), 'removeParticipant')).length, 1);

      // A sheet that is not in the group: 404 and no false log entry.
      await reject(
        () => svc.removeParticipantAdmin(T(70), p, admin),
        404,
        'already removed'
      );
      await reject(
        () => svc.removeParticipantAdmin(T(70), 'a'.repeat(24), admin),
        404,
        'never in the group'
      );
      assert.equal(
        (await logsOf(T(70), 'removeParticipant')).length,
        1,
        'no log when nothing was removed'
      );

      // Which owner makes a sheet unavailable, and the search limit.
      assert.equal(
        cands.find((c) => c.player._id === adminOwn)?.ownedBy,
        'actor'
      );
      assert.equal(
        cands.find((c) => c.player._id === narratorOwn)?.ownedBy,
        'narrator'
      );
      assert.ok(svc.CANDIDATES_LIMIT >= 1);
      const capped = await base.listCandidates(T(70), admin, {
        q: 'zz-advadm-test',
        limit: 2,
      });
      assert.equal(capped.length, 2, 'limit applies');
      assert.equal(
        String((await logsOf(T(70), 'addParticipant'))[0].playerId),
        p
      );
    });

    await test('participants: finished adventure refuses add and remove (409)', async () => {
      await mkAdv(T(71), IDS.n1, 'Fim');
      const p = await sheet();
      await svc.addParticipantAdmin(T(71), p, admin);
      await base.finishAdventure(T(71), admin, { ledgerSeal: '', xpAll: 1 });
      await reject(
        async () => svc.addParticipantAdmin(T(71), await sheet(), admin),
        409,
        'add'
      );
      await reject(
        () => svc.removeParticipantAdmin(T(71), p, admin),
        409,
        'remove'
      );
      assert.equal((await raw(T(71)))!.participants.length, 1);
      assert.equal(
        (await logsOf(T(71), 'removeParticipant')).length,
        0,
        'no log for a refusal'
      );
    });

    await test('admin view: missing and unapproved sheets are flagged', async () => {
      await mkAdv(T(72), IDS.n1, 'Estados');
      const ok = await sheet();
      const gone = await sheet();
      const unapproved = await sheet();
      for (const p of [ok, gone, unapproved])
        await svc.addParticipantAdmin(T(72), p, admin);
      await Player.deleteOne({ _id: gone });
      await Player.updateOne(
        { _id: unapproved },
        { $set: { status: 'draft' } }
      );
      const view = await svc.getAdventureAdmin(T(72), admin);
      const st = (id: string) =>
        view.participants.find((x) => x.playerId === id)!;
      assert.equal(st(ok).sheetState, 'ok');
      assert.equal(st(gone).sheetState, 'missing');
      assert.equal(st(gone).sheet, null);
      assert.equal(st(unapproved).sheetState, 'unapproved');
      assert.ok(st(unapproved).sheet, 'sheet still shown');
      assert.equal(view.participants.length, 3);
      // The public embed drops what the admin sees.
      const pub = (await base.getAdventureView(T(72)))!;
      assert.deepEqual(
        pub.participants.map((x) => x.player._id),
        [ok]
      );
      // A sheet with no status field is an old, accepted one.
      const old = await sheet();
      await Player.collection.updateOne(
        { _id: new (await import('mongoose')).Types.ObjectId(old) },
        { $unset: { status: '' } }
      );
      await svc.addParticipantAdmin(T(72), old, admin);
      assert.equal(
        (await svc.getAdventureAdmin(T(72), admin)).participants.find(
          (x) => x.playerId === old
        )!.sheetState,
        'ok'
      );
      await reject(() => svc.getAdventureAdmin(T(999), admin), 404, 'get 404');
    });

    await test('reopen: refused with pending xp or a sheet busy elsewhere; ok otherwise', async () => {
      await mkAdv(T(73), IDS.n1, 'Reabre');
      const p = await sheet();
      await svc.addParticipantAdmin(T(73), p, admin);
      await reject(() => svc.reopenAdventureAdmin(T(73), admin), 409, 'active');
      await base.finishAdventure(T(73), admin, { ledgerSeal: '', xpAll: 15 });
      assert.equal(await xpOf(p), 15);

      // A sheet that went on to another active adventure.
      await mkAdv(T(74), IDS.n2, 'Ocupa');
      await svc.addParticipantAdmin(T(74), p, admin);
      await assert.rejects(
        () => svc.reopenAdventureAdmin(T(73), admin),
        (e: { status?: number; message: string }) =>
          e.status === 409 && e.message.includes('Ocupa')
      );
      assert.equal((await raw(T(73)))!.status, 'finished');
      await svc.removeParticipantAdmin(T(74), p, admin);

      // Pending xp.
      await Adventure.updateOne(
        { forumTopicId: T(73) },
        {
          $set: {
            'participants.0.xpStatus': 'pending',
            'participants.0.xpPendingSince': new Date(),
          },
        }
      );
      await reject(
        () => svc.reopenAdventureAdmin(T(73), admin),
        409,
        'pending'
      );
      assert.equal(
        (await svc.getAdventureAdmin(T(73), admin)).canReopen,
        false
      );
      assert.equal((await logsOf(T(73), 'reopen')).length, 0);
      await Adventure.updateOne(
        { forumTopicId: T(73) },
        { $set: { 'participants.0.xpStatus': 'granted' } }
      );

      assert.equal((await svc.getAdventureAdmin(T(73), admin)).canReopen, true);
      const reopened = await svc.reopenAdventureAdmin(T(73), admin);
      assert.equal(reopened.status, 'active');
      assert.equal(reopened.finishedAt, undefined);
      assert.equal(reopened.finishedBy, undefined);
      assert.equal(await xpOf(p), 15, 'xp stays');
      assert.equal((await logsOf(T(73), 'reopen')).length, 1);
      await reject(
        () => svc.reopenAdventureAdmin(T(73), admin),
        409,
        'already active'
      );
      await reject(() => svc.reopenAdventureAdmin(T(999), admin), 404, '404');
    });

    await test('finished view: finishedBy and canReopen', async () => {
      await mkAdv(T(75), IDS.n1, 'Quem');
      await svc.addParticipantAdmin(T(75), await sheet(), admin);
      await base.finishAdventure(T(75), admin, { ledgerSeal: '', xpAll: 1 });
      const view = await svc.getAdventureAdmin(T(75), admin);
      assert.equal(view.finishedBy?.forumUserId, IDS.admin);
      assert.equal(view.finishedBy?.username, 'zz-advadm-admin');
      assert.ok(view.finishedAt);
      assert.equal(view.canReopen, true);
      assert.equal(view.hasPendingXp, false);
    });

    await test('retryXp: sends the failed grant once and logs it', async () => {
      await mkAdv(T(76), IDS.n1, 'Reenvio');
      const ok = await sheet();
      const gone = await sheet();
      await svc.addParticipantAdmin(T(76), ok, admin);
      await svc.addParticipantAdmin(T(76), gone, admin);
      const goneDoc = await Player.findById(gone).lean();
      await Player.deleteOne({ _id: gone });
      const summary = await base.finishAdventure(T(76), admin, {
        ledgerSeal: '',
        xpAll: 50,
      });
      assert.equal(summary.failed, 1);
      assert.equal(
        (await svc.getAdventureAdmin(T(76), admin)).hasFailedXp,
        true
      );

      const still = await svc.retryXpAdmin(T(76), admin);
      assert.equal(still.summary.failed, 1, 'still gone');
      await Player.create(goneDoc!);
      const results = await Promise.all([
        svc.retryXpAdmin(T(76), admin),
        svc.retryXpAdmin(T(76), admin),
      ]);
      assert.equal(
        results.reduce((s, r) => s + r.summary.lines.length, 0),
        1
      );
      assert.equal(await xpOf(gone), 50);
      assert.equal((await eventsOf(gone)).length, 1);
      assert.equal(await xpOf(ok), 50, 'granted ones untouched');
      const last = results.find((r) => r.summary.lines.length)!;
      assert.equal(last.summary.lines[0].status, 'granted');
      assert.equal(
        last.view.participants.find((x) => x.playerId === gone)!.xpStatus,
        'granted'
      );
      assert.equal(
        (await svc.getAdventureAdmin(T(76), admin)).hasFailedXp,
        false
      );
      const withLines = (await logsOf(T(76), 'retryXp')).filter(
        (l) => l.changes?.length
      );
      assert.equal(withLines.length, 2, 'a failed line and a granted line');
      assert.ok(withLines.some((l) => l.changes![0].field === `xp:${gone}`));
      await reject(() => svc.retryXpAdmin(T(70), admin), 409, 'not finished');
    });

    await test('retryXpEmbed: narrator of the adventure resends once, others are refused', async () => {
      await mkAdv(T(77), IDS.n1, 'Reenvio pelo quadro');
      const ok = await sheet();
      const gone = await sheet();
      await svc.addParticipantAdmin(T(77), ok, admin);
      await svc.addParticipantAdmin(T(77), gone, admin);
      const goneDoc = await Player.findById(gone).lean();
      await Player.deleteOne({ _id: gone });
      assert.equal(
        (
          await base.finishAdventure(T(77), admin, {
            ledgerSeal: '',
            xpAll: 40,
          })
        ).failed,
        1
      );
      await Player.create(goneDoc!);

      const otherNarrator: Actor = {
        username: 'zz-advadm-n2',
        forumUserId: IDS.n2,
        role: 'narrator',
      };
      const viewer: Actor = {
        username: 'zz-advadm-viewer',
        forumUserId: IDS.viewer,
        role: 'viewer',
      };
      await reject(() => svc.retryXpEmbed(T(77), null), 401, 'anonymous');
      await reject(() => svc.retryXpEmbed(T(77), viewer), 403, 'viewer');
      await reject(
        () => svc.retryXpEmbed(T(77), otherNarrator),
        403,
        'other narrator'
      );
      assert.equal(await xpOf(gone), 0, 'refused calls pay nothing');
      assert.equal(
        (await logsOf(T(77), 'retryXp')).length,
        0,
        'and log nothing'
      );

      // Two parallel calls from the adventure's own narrator: paid once.
      const results = await Promise.all([
        svc.retryXpEmbed(T(77), narrator),
        svc.retryXpEmbed(T(77), narrator),
      ]);
      assert.equal(
        results.reduce((sum, r) => sum + r.lines.length, 0),
        1,
        'one line in total'
      );
      assert.equal(await xpOf(gone), 40);
      assert.equal((await eventsOf(gone)).length, 1);
      assert.equal(await xpOf(ok), 40, 'granted ones untouched');
      const again = await svc.retryXpEmbed(T(77), narrator);
      assert.equal(again.lines.length, 0, 'nothing left to send');
      assert.equal(await xpOf(gone), 40, 'idempotent');

      const logs = await logsOf(T(77), 'retryXp');
      assert.equal(logs.length, 1, 'only the call that paid is logged');
      assert.ok(logs.every((l) => l.via === 'embed'));
      assert.ok(logs.every((l) => l.byUsername === 'zz-advadm-n1'));
      // An admin goes through the same door too.
      assert.equal((await svc.retryXpEmbed(T(77), admin)).lines.length, 0);
      await reject(
        () => svc.retryXpEmbed(T(70), narrator),
        409,
        'not finished'
      );
    });

    await test('retryXp: a resend with nothing pending logs nothing', async () => {
      await mkAdv(T(310), IDS.n1, 'Sem pendencias');
      const p = await sheet();
      await svc.addParticipantAdmin(T(310), p, admin);
      await base.finishAdventure(T(310), admin, { ledgerSeal: '', xpAll: 5 });
      const before = (await logsOf(T(310), 'retryXp')).length;
      const adminRes = await svc.retryXpAdmin(T(310), admin);
      assert.equal(adminRes.summary.lines.length, 0);
      const embedRes = await svc.retryXpEmbed(T(310), narrator);
      assert.equal(embedRes.lines.length, 0);
      assert.equal((await logsOf(T(310), 'retryXp')).length, before);
    });

    await test('delete: a participant who joins after the read is "changed", not "xp started"', async () => {
      const p = await sheet();
      await mkAdv(T(311), IDS.n1, 'Mudou');
      const orig = Adventure.findOneAndDelete.bind(Adventure);
      (Adventure as unknown as { findOneAndDelete: unknown }).findOneAndDelete =
        (...args: unknown[]) => ({
          lean: async () => {
            await Adventure.updateOne(
              { forumTopicId: T(311) },
              { $push: { participants: { playerId: p } } }
            );
            return (
              orig as unknown as (...a: unknown[]) => { lean: () => unknown }
            )(...args).lean();
          },
        });
      try {
        await assert.rejects(
          () => svc.deleteAdventureAdmin(T(311), undefined, admin),
          (e: { status?: number; message: string }) =>
            e.status === 409 && e.message.includes('A aventura mudou')
        );
      } finally {
        (
          Adventure as unknown as { findOneAndDelete: unknown }
        ).findOneAndDelete = orig;
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(311) }), 1);
    });

    await test('list: the attention sort reads at most the cap and keeps paging whole', async () => {
      for (let i = 0; i < 5; i += 1)
        await mkAdv(T(320 + i), IDS.n1, `Teto ${i}`);
      const q = buildAdventureListQuery({ sort: 'attention', limit: 4 });
      const scoped = {
        ...q,
        filter: { forumTopicId: { $gte: T(320), $lte: T(324) } },
      };
      const topics = async (query: typeof scoped) =>
        (await svc.fetchPage(query, 2)).map((a) => a.forumTopicId);
      assert.deepEqual(await topics(scoped), [T(324), T(323), T(322), T(321)]);
      assert.deepEqual(await topics({ ...scoped, skip: 4 }), [T(320)]);
      assert.deepEqual(await topics({ ...scoped, skip: 3, limit: 1 }), [
        T(321),
      ]);
      assert.deepEqual(await topics({ ...scoped, skip: 1, limit: 2 }), [
        T(323),
        T(322),
      ]);
      const whole = (await svc.fetchPage(scoped)).map((a) => a.forumTopicId);
      assert.deepEqual(
        whole,
        [T(324), T(323), T(322), T(321)],
        'under the cap'
      );
    });

    await test('list: attention sort and xp filter work on the database', async () => {
      const p = await sheet();
      const mk = (
        topic: number,
        status: 'active' | 'finished',
        xp?: IPart['xpStatus'],
        day = 1
      ) =>
        direct({
          topic,
          status,
          createdAt: new Date(`2026-03-0${day}T12:00:00Z`),
          participants: xp ? [{ playerId: p, xpStatus: xp, xpAwarded: 5 }] : [],
        });
      await mk(T(110), 'finished', 'granted', 5);
      await mk(T(111), 'active', undefined, 4);
      await mk(T(112), 'finished', 'pending', 3);
      await mk(T(113), 'finished', 'failed', 2);
      await mk(T(114), 'active', undefined, 6);
      // XP delivered but the items failed: it must rank (and count) as failed.
      await direct({
        topic: T(115),
        status: 'finished',
        createdAt: new Date('2026-03-01T12:00:00Z'),
        participants: [
          {
            playerId: p,
            xpStatus: 'granted',
            xpAwarded: 5,
            lootStatus: 'failed',
          },
        ],
      });
      const mine = (items: { forumTopicId: number }[]) =>
        items
          .map((i) => i.forumTopicId)
          .filter((t) => t >= T(110) && t <= T(115));
      const ranked = await svc.listAdventures(
        { sort: 'attention', limit: 100 },
        admin
      );
      assert.deepEqual(mine(ranked.items), [
        T(113),
        T(115),
        T(112),
        T(114),
        T(111),
        T(110),
      ]);
      const any = await svc.listAdventures(
        { xp: 'any', sort: 'attention', limit: 100 },
        admin
      );
      assert.deepEqual(mine(any.items), [T(113), T(115), T(112)]);
      const lootRow = any.items.find((i) => i.forumTopicId === T(115));
      assert.deepEqual(lootRow?.xp, { granted: 0, failed: 1, pending: 0 });
      const failedOnly = await svc.listAdventures(
        { xp: 'failed', limit: 100 },
        admin
      );
      assert.deepEqual(mine(failedOnly.items), [T(113), T(115)]);
      // Paging follows the same order (page of 1 over the ranked list).
      const total = ranked.total;
      const last = await svc.listAdventures(
        { sort: 'attention', limit: 1, page: total },
        admin
      );
      assert.equal(last.items.length, 1);
      assert.equal(last.page, total);
    });

    // ── Log ─────────────────────────────────────────────
    await test('log: one entry per action, delete keeps a full snapshot', async () => {
      const topic = T(90);
      forum.set(topic, 'Registro');
      await mkAdv(topic, IDS.n1);
      await svc.updateAdventureAdmin(topic, { title: 'Registro 2' }, admin);
      const p = await sheet();
      const q = await sheet();
      await svc.addParticipantAdmin(topic, p, admin);
      await svc.addParticipantAdmin(topic, q, admin);
      await svc.removeParticipantAdmin(topic, q, admin);
      await base.finishAdventure(topic, admin, { ledgerSeal: '', xpAll: 7 });
      await svc.retryXpAdmin(topic, admin);
      await svc.reopenAdventureAdmin(topic, admin);
      await svc.deleteAdventureAdmin(topic, topic, admin);

      const logs = await listAdventureLogs(topic);
      const count = (a: string) => logs.filter((l) => l.action === a).length;
      assert.equal(logs.length, 8);
      assert.equal(count('finish'), 1);
      assert.equal(count('create'), 1);
      assert.equal(count('update'), 1);
      assert.equal(count('addParticipant'), 2);
      assert.equal(count('removeParticipant'), 1);
      assert.equal(count('retryXp'), 0, 'nothing to resend: no entry');
      assert.equal(count('reopen'), 1);
      assert.equal(count('delete'), 1);
      assert.ok(
        logs.every(
          (l) =>
            l.via === (l.action === 'finish' ? 'embed' : 'app') &&
            l.byUsername === admin.username &&
            l.byForumUserId === admin.forumUserId
        )
      );
      assert.ok(logs.every((l) => l.forumTopicId === topic));
      assert.equal(new Set(logs.map((l) => l.adventureId)).size, 1);
      const ats = logs.map((l) => Date.parse(l.at));
      assert.deepEqual(
        ats,
        [...ats].sort((x, y) => y - x),
        'newest first'
      );

      const del = (await Log.findOne({
        forumTopicId: topic,
        action: 'delete',
      }).lean())!;
      const snap = del.snapshot as Record<string, unknown> & {
        participants: { playerId: string; xpStatus: string }[];
      };
      assert.equal(snap.topicTitle, 'Registro 2');
      assert.equal(snap.narratorUsername, 'zz-advadm-n1');
      assert.equal(snap.status, 'active', 'reopened before deleting');
      assert.equal(snap.participants.length, 1);
      assert.equal(snap.participants[0].playerId, p);
      assert.equal(snap.participants[0].xpStatus, 'granted');
      // Participant entries carry the sheet; others do not.
      assert.equal(
        String((await logsOf(topic, 'removeParticipant'))[0].playerId),
        q
      );
      assert.equal((await logsOf(topic, 'create'))[0].playerId, undefined);
    });

    await test('log: a failing log never breaks the operation', async () => {
      await assert.doesNotReject(() =>
        recordAdventureLog({
          adventureId: 'not-an-id',
          forumTopicId: T(91),
          action: 'bogus' as never,
          via: 'app',
        })
      );
      assert.equal((await logsOf(T(91))).length, 0);

      await mkAdv(T(92), IDS.n1, 'Sem log');
      const orig = Log.create.bind(Log);
      const origError = console.error;
      const quiet: unknown[][] = [];
      console.error = (...a: unknown[]) => void quiet.push(a);
      (Log as unknown as { create: unknown }).create = () =>
        Promise.reject(new Error('log down'));
      try {
        const v = await svc.updateAdventureAdmin(
          T(92),
          { title: 'Mudou' },
          admin
        );
        assert.equal(v.topicTitle, 'Mudou');
        const p = await sheet();
        const added = await svc.addParticipantAdmin(T(92), p, admin);
        assert.equal(added.participants.length, 1);
        assert.deepEqual(await svc.deleteAdventureAdmin(T(92), T(92), admin), {
          deleted: true,
          forumTopicId: T(92),
        });
      } finally {
        (Log as unknown as { create: unknown }).create = orig;
        console.error = origError;
      }
      assert.equal(await Adventure.countDocuments({ forumTopicId: T(92) }), 0);
      assert.deepEqual(
        (await logsOf(T(92))).map((l) => l.action),
        ['create'],
        'only the entry written before the log broke'
      );
      assert.ok(quiet.some((a) => String(a[0]).includes('Adventure log')));
      assert.ok(
        !quiet.some((a) => a.some((x) => String(x).includes('zz-advadm'))),
        'no personal data in the console line'
      );
    });

    await test('app actor: no session is anonymous', async () => {
      // Without a request context the session lookup cannot succeed: the
      // resolver must answer "no access" rather than throw an admin.
      const r = await svc.resolveAppAdventureActor().catch(() => null);
      assert.ok(r === null || (r.actor === null && r.session === null));
    });
  } finally {
    await finish();
    const { counts, total } = await leftovers();
    if (total) {
      console.error('FAIL  leftovers after cleanup:', counts);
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
