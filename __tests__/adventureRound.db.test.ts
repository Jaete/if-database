/**
 * Rounds of an adventure (history, origins, public report) contra o banco
 * REAL, só com tópicos 990001100+ e fichas `zz-adv-test-rnd-*` (apagados antes
 * e depois). Roda com `ALLOW_DB_TESTS=1 npx tsx __tests__/adventureRound.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990001100;
const TOPIC_MAX = 990001200;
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

const admin = { username: 'adm-rnd', forumUserId: 41, role: 'admin' };
const nar = { username: 'nar-rnd', forumUserId: 42, role: 'narrator' };
const OWNER = 987690000;
const ICON = 'https://example.test/zz-adv-test-rnd-icon.png';

async function main() {
  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Item } = await import('../db/items/items');
  const { default: SheetAudit } = await import('../db/sheetAudit/sheetAudits');
  const { default: Log } = await import('../db/adventureLogs/adventureLogs');
  const svc = await import('../services/adventure.service');
  const ledgerSvc = await import('../services/adventureLedger.service');
  const { ledgerSeal } = await import('../lib/adventureLedger');
  const { xpToNext } = await import('../lib/xp');
  const { NextRequest } = await import('next/server');
  const statusRoute =
    await import('../app/api/embed/adventures/[topicId]/status/route');
  type IAdv = import('../db/adventures/adventure').IAdventure;

  const cleanups: (() => Promise<unknown>)[] = [];
  const cleanup = async () => {
    for (const fn of cleanups.splice(0)) await fn();
    const range = { $gte: TOPIC_MIN, $lt: TOPIC_MAX };
    const advs = await Adventure.find({ forumTopicId: range })
      .select('_id')
      .lean();
    await Event.deleteMany({ adventureId: { $in: advs.map((a) => a._id) } });
    await Adventure.deleteMany({ forumTopicId: range });
    await Log.deleteMany({ forumTopicId: range });
    const ps = await Player.find({ slug: /^zz-adv-test-rnd-/ })
      .select('_id')
      .lean();
    const ids = ps.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: ids } });
    await SheetAudit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ slug: /^zz-adv-test-rnd-/ });
    await Item.collection.deleteMany({ slug: /^zz-adv-test-rnd-/ });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }

  let n = 0;
  const sheet = async (extra: Record<string, unknown> = {}) => {
    n += 1;
    const p = (await Player.create({
      slug: `zz-adv-test-rnd-${Date.now()}-${n}`,
      name: `Rnd ${n}`,
      race: 'Humano',
      gender: 'x',
      class: 'Guerreiro',
      level: 1,
      image: `https://example.test/rnd-${n}.png`,
      experience: { current: 0, nextLevel: 0 },
      ownerForumUserId: OWNER + n,
      ownerUsername: `dono-rnd${n}`,
      status: 'approved',
      ...extra,
    })) as unknown as { _id: Types.ObjectId };
    return String(p._id);
  };
  const advOf = (topic: number, ids: string[], extra = {}) =>
    Adventure.create({
      forumTopicId: topic,
      narratorForumUserId: nar.forumUserId,
      narratorUsername: nar.username,
      topicTitle: `Rodadas ${topic}`,
      status: 'active',
      participants: ids.map((id) => ({
        playerId: id,
        addedAt: new Date(),
        addedByForumUserId: nar.forumUserId,
      })),
      ...extra,
    });
  const raw = (topic: number) =>
    Adventure.findOne({ forumTopicId: topic }).lean<IAdv>();
  const seal = async (topic: number) =>
    ledgerSeal((await raw(topic))!.ledger ?? []);
  let post = 5000;
  const addXp = (topic: number, who: Record<string, number>, reason: string) =>
    ledgerSvc.createLedgerEntry(
      topic,
      nar,
      {
        kind: 'xp',
        reason,
        recipients: Object.entries(who).map(([playerId, xp]) => ({
          playerId,
          xp,
        })),
      },
      { forumPostId: (post += 1) }
    );
  const addItem = (
    topic: number,
    who: Record<
      string,
      { gil?: number; items?: { itemId: string; name: string; qty: number }[] }
    >
  ) =>
    ledgerSvc.createLedgerEntry(
      topic,
      nar,
      {
        kind: 'item',
        reason: 'Saque do covil',
        recipients: Object.entries(who).map(([playerId, v]) => ({
          playerId,
          ...v,
        })),
      },
      { forumPostId: (post += 1) }
    );
  const statusOf = async (topic: number) => {
    const res = await statusRoute.GET(
      new NextRequest(`http://localhost/api/embed/adventures/${topic}/status`),
      { params: Promise.resolve({ topicId: String(topic) }) }
    );
    assert.equal(res.status, 200);
    const text = await res.text();
    return { text, json: JSON.parse(text) };
  };

  try {
    await cleanup();
    await svc.ensureIndexes();

    // Throwaway catalog items: one with an icon, one to make a delivery fail.
    const template = (await Item.collection.findOne({ kind: 'misc' }))!;
    const mk = (tag: string, extra: Record<string, unknown> = {}) => {
      const id = new Types.ObjectId();
      const doc = {
        ...template,
        _id: id,
        source: { key: `zz-adv-test-rnd-${tag}-${Date.now()}` },
        slug: `zz-adv-test-rnd-${tag}-${Date.now()}`,
        name: `Rnd ${tag}`,
        ...extra,
      };
      return { id, doc, ref: { itemId: String(id), name: doc.name, qty: 1 } };
    };
    const potion = mk('potion', { icon: ICON, offShop: false });
    const ghost = mk('ghost');
    await Item.collection.insertMany([potion.doc, ghost.doc]);

    await test('rodada gravada: retrato, origens (lançamento, bônus, gil da missão) e finishPostId', async () => {
      const [a, b] = [await sheet(), await sheet()];
      await advOf(T(1), [a, b]);
      await addXp(T(1), { [a]: 100 }, 'Chefe derrotado');
      await addItem(T(1), {
        [a]: { gil: 40, items: [{ ...potion.ref, qty: 2 }] },
      });
      const entries = (await raw(T(1)))!.ledger!;
      await svc.finishAdventure(T(1), nar, {
        xpAll: 300,
        overrides: { [b]: 150 },
        bonus: { [b]: { xp: 25, reason: 'Heroísmo' } },
        gilAll: 10,
        gilOverrides: { [b]: 3 },
        ledgerSeal: await seal(T(1)),
        receiptLabel: 'Missão rank B',
        finishPostId: 777,
      });
      const doc = (await raw(T(1)))!;
      assert.equal(doc.rounds!.length, 1);
      const r = doc.rounds![0];
      assert.equal(r.round, 1);
      assert.equal(r.finishPostId, 777);
      assert.equal(r.receiptLabel, 'Missão rank B');
      assert.equal(r.finishedByForumUserId, nar.forumUserId);
      const pa = r.participants.find((p) => String(p.playerId) === a)!;
      const pb = r.participants.find((p) => String(p.playerId) === b)!;
      assert.equal(pa.name, 'Rnd 1');
      assert.equal(pa.className, 'Guerreiro');
      assert.equal(pa.level, 1);
      assert.equal(pa.ownerUsername, 'dono-rnd1');
      assert.equal(pa.xp, 400);
      assert.deepEqual(
        pa.xpLines.map((l) => [l.line, l.value, l.scope, l.kind]),
        [
          ['Missão rank B', 300, 'group', 'source'],
          ['Chefe derrotado', 100, 'individual', 'entry'],
        ]
      );
      const xpEntry = entries.find((e) => e.kind === 'xp')!;
      assert.equal(String(pa.xpLines[1].entryId), String(xpEntry._id));
      assert.equal(pa.xpLines[1].forumPostId, xpEntry.forumPostId);
      assert.equal(pa.gil, 50);
      assert.deepEqual(
        pa.gilLines.map((l) => [l.source, l.value, l.scope]),
        [
          ['mission', 10, 'group'],
          ['entry', 40, 'individual'],
        ]
      );
      assert.equal(pa.gilLines[1].reason, 'Saque do covil');
      assert.equal(pa.items.length, 1);
      assert.equal(pa.items[0].qty, 2);
      assert.equal(pa.items[0].icon, ICON);
      assert.ok(pa.items[0].entryId && pa.items[0].forumPostId);
      assert.deepEqual(
        pb.xpLines.map((l) => [l.line, l.value, l.scope, l.kind]),
        [
          ['Missão rank B', 150, 'individual', 'source'],
          ['Heroísmo', 25, 'individual', 'bonus'],
        ]
      );
      assert.deepEqual(
        pb.gilLines.map((l) => [l.source, l.value, l.scope]),
        [['mission', 3, 'individual']]
      );
      assert.equal(pa.xpStatus, 'granted');
      assert.equal(pa.lootStatus, 'granted');
      assert.equal(pb.lootStatus, 'granted', 'mission gil counts as loot');
      assert.deepEqual(
        r.sources.map((s) => [s.kind, s.unit, s.value]),
        [
          ['source', 'xp', 300],
          ['source', 'gil', 10],
          ['entry', 'xp', 100],
          ['entry', 'gil', 40],
          ['entry', 'item', 2],
        ]
      );
      // The log carries the round and its sources.
      const log = await Log.findOne({
        forumTopicId: T(1),
        action: 'finish',
      }).lean<{
        changes: { field: string; after: Record<string, unknown> }[];
      }>();
      const roundChange = log!.changes.find((c) => c.field === 'round')!;
      assert.equal(roundChange.after.round, 1);
      assert.equal(roundChange.after.finishPostId, 777);
      assert.equal((roundChange.after.sources as unknown[]).length, 5);
      assert.ok(
        log!.changes
          .filter((c) => c.field.startsWith('sheet:'))
          .every((c) => c.after.round === 1)
      );
    });

    await test('finishPostId inválido é recusado; sem ele a rodada não o tem', async () => {
      const a = await sheet();
      await advOf(T(2), [a]);
      for (const bad of [0, -1, 1.5, '5' as unknown as number]) {
        await reject(
          async () =>
            svc.finishAdventure(T(2), nar, {
              xpAll: 10,
              ledgerSeal: await seal(T(2)),
              finishPostId: bad,
            }),
          400,
          String(bad)
        );
      }
      assert.equal((await raw(T(2)))!.status, 'active');
      await svc.finishAdventure(T(2), nar, {
        xpAll: 10,
        ledgerSeal: await seal(T(2)),
      });
      assert.equal((await raw(T(2)))!.rounds![0].finishPostId, undefined);
    });

    await test('levelUnlocked quando o XP cobre a subida; ausente quando não', async () => {
      const need = xpToNext(1)!;
      const near = await sheet({
        experience: { current: need - 10, nextLevel: 0 },
      });
      const far = await sheet();
      await advOf(T(3), [near, far]);
      await svc.finishAdventure(T(3), nar, {
        xpAll: 50,
        ledgerSeal: await seal(T(3)),
      });
      const r = (await raw(T(3)))!.rounds![0];
      const pn = r.participants.find((p) => String(p.playerId) === near)!;
      const pf = r.participants.find((p) => String(p.playerId) === far)!;
      assert.equal(pn.level, 1, 'sealed level stays');
      assert.equal(pn.levelUnlocked, 2);
      assert.equal(pf.levelUnlocked, undefined);
      const { json } = await statusOf(T(3));
      const names = json.report.participants as {
        name: string;
        levelUnlocked: number | null;
      }[];
      assert.equal(names.find((p) => p.name === pn.name)!.levelUnlocked, 2);
      assert.equal(names.find((p) => p.name === pf.name)!.levelUnlocked, null);
    });

    await test('retry que entrega depois atualiza a rodada (status, erro, nada de duplicar)', async () => {
      const a = await sheet();
      await advOf(T(4), [a]);
      await addItem(T(4), { [a]: { items: [{ ...ghost.ref }] } });
      await Item.collection.deleteOne({ _id: ghost.id });
      await svc.finishAdventure(T(4), nar, {
        xpAll: 20,
        ledgerSeal: await seal(T(4)),
      });
      let p = (await raw(T(4)))!.rounds![0].participants[0];
      assert.equal(p.xpStatus, 'granted');
      assert.equal(p.lootStatus, 'failed');
      assert.match(p.lootError ?? '', /saiu do catálogo/);

      // Public status: failed shows, the message never does.
      const mid = await statusOf(T(4));
      assert.equal(mid.json.delivery, 'partial');
      assert.equal(mid.json.report.participants[0].lootState, 'failed');
      assert.ok(!mid.text.includes('saiu do catálogo'));

      await Item.collection.insertOne(ghost.doc);
      await svc.retryFailedPayouts(T(4), nar);
      p = (await raw(T(4)))!.rounds![0].participants[0];
      assert.equal(p.lootStatus, 'granted');
      assert.equal(p.lootError, undefined);
      assert.equal((await raw(T(4)))!.rounds!.length, 1);
      assert.equal((await statusOf(T(4))).json.delivery, 'done');
    });

    await test('reabrir + nova finalização: rodada 2 nasce e a 1 fica intacta', async () => {
      const a = await sheet();
      await advOf(T(5), [a]);
      await addXp(T(5), { [a]: 10 }, 'Primeira');
      await svc.finishAdventure(T(5), nar, {
        xpAll: 100,
        ledgerSeal: await seal(T(5)),
        finishPostId: 11,
      });
      const first = JSON.stringify((await raw(T(5)))!.rounds![0]);
      await svc.reopenAdventure(T(5), admin);
      assert.equal(JSON.stringify((await raw(T(5)))!.rounds![0]), first);
      assert.equal((await raw(T(5)))!.rounds!.length, 1);

      await addXp(T(5), { [a]: 7 }, 'Segunda');
      await svc.finishAdventure(T(5), nar, {
        xpAll: 0,
        ledgerSeal: await seal(T(5)),
      });
      const doc = (await raw(T(5)))!;
      assert.equal(doc.rounds!.length, 2);
      assert.equal(JSON.stringify(doc.rounds![0]), first, 'round 1 untouched');
      assert.equal(doc.rounds![1].round, 2);
      assert.equal(doc.rounds![1].participants[0].xp, 7);
      assert.deepEqual(
        doc.rounds![1].participants[0].xpLines.map((l) => l.line),
        ['Segunda']
      );
      const { json } = await statusOf(T(5));
      assert.equal(json.round, 2);
      assert.equal(json.reportRound, 2);
      assert.equal(json.report.participants[0].xp, 7);
    });

    await test('visão do editor traz rodadas com erros; a pública não', async () => {
      const a = await sheet();
      await advOf(T(6), [a]);
      await addItem(T(6), { [a]: { items: [{ ...ghost.ref }] } });
      await Item.collection.deleteOne({ _id: ghost.id });
      await svc.finishAdventure(T(6), nar, {
        xpAll: 5,
        ledgerSeal: await seal(T(6)),
      });
      await Item.collection.insertOne(ghost.doc);
      const editor = (await svc.getAdventureView(T(6), {
        includeErrors: true,
      }))!;
      assert.equal(editor.rounds!.length, 1);
      assert.match(
        editor.rounds![0].participants[0].lootError ?? '',
        /catálogo/
      );
      assert.ok(editor.rounds![0].participants[0].items[0].entryId);
      assert.equal(editor.round, 1);
      const pub = (await svc.getAdventureView(T(6)))!;
      assert.equal(pub.rounds, undefined);
      assert.ok(!JSON.stringify(pub).includes('catálogo'));
    });

    await test('/status público: forma, narrador, sem erros nem ids internos', async () => {
      const a = await sheet();
      await advOf(T(7), [a]);
      await addXp(T(7), { [a]: 30 }, 'Ideia');
      const before = await statusOf(T(7));
      assert.equal(before.json.exists, true);
      assert.equal(before.json.status, 'active');
      assert.equal(before.json.narratorUsername, nar.username);
      assert.equal(before.json.narratorForumUserId, nar.forumUserId);
      assert.equal(before.json.topicTitle, `Rodadas ${T(7)}`);
      assert.equal(before.json.round, 0);
      assert.equal(before.json.reportRound, null);
      assert.equal(before.json.report, null);
      assert.equal(before.json.delivery, 'none');
      assert.equal(before.json.entries.length, 1);
      assert.equal(before.json.entries[0].settled, false);

      await svc.finishAdventure(T(7), nar, {
        xpAll: 100,
        ledgerSeal: await seal(T(7)),
      });
      const { text, json } = await statusOf(T(7));
      assert.equal(json.delivery, 'done');
      assert.equal(json.pendingSince, undefined);
      const rp = json.report.participants[0];
      assert.equal(rp.name, `Rnd ${n}`);
      assert.equal(rp.className, 'Guerreiro');
      assert.equal(rp.ownerUsername, `dono-rnd${n}`);
      assert.match(rp.image, /rnd-/);
      assert.equal(rp.xp, 130);
      assert.equal(rp.xpState, 'ok');
      assert.deepEqual(
        rp.xpLines.map((l: { line: string; postId: number | null }) => [
          l.line,
          typeof l.postId,
        ]),
        [
          ['Recibo da aventura', 'object'],
          ['Ideia', 'number'],
        ]
      );
      assert.deepEqual(json.report.totals, { xp: 130, gil: 0, items: 0 });
      assert.equal(json.report.sources[0].recipients, 'all');
      for (const banned of [
        'xpError',
        'lootError',
        'ownerForumUserId',
        'createdByForumUserId',
        'addedByForumUserId',
        'finishedByForumUserId',
        'entryId',
      ]) {
        assert.ok(!text.includes(banned), banned);
      }
    });

    await test('várias fontes de XP: relatório lista cada uma, soma confere', async () => {
      const [a, b] = [await sheet(), await sheet()];
      await advOf(T(20), [a, b]);
      await reject(
        () =>
          svc.finishAdventure(T(20), nar, {
            xpAll: 999,
            xpSources: [{ label: 'A', value: 500 }],
            ledgerSeal: '',
          }),
        400,
        'sum mismatch'
      );
      await reject(
        () =>
          svc.finishAdventure(T(20), nar, {
            xpAll: Number.NaN,
            xpSources: [{ label: '', value: 500 }],
            ledgerSeal: '',
          }),
        400,
        'empty label'
      );
      // xpAll may be left out: it is the sum of the sources.
      const summary = await svc.finishAdventure(T(20), nar, {
        xpAll: Number.NaN,
        xpSources: [
          { label: 'Missão rank C', value: 750 },
          { label: 'Exploração', value: 500 },
        ],
        overrides: { [b]: 100 },
        ledgerSeal: '',
      });
      assert.equal(summary.failed, 0);
      const r = (await raw(T(20)))!.rounds![0];
      assert.deepEqual(
        r.sources.map((s) => [s.line, s.value, s.scope, s.kind]),
        [
          ['Missão rank C', 750, 'group', 'source'],
          ['Exploração', 500, 'group', 'source'],
        ]
      );
      const pa = r.participants.find((p) => String(p.playerId) === a)!;
      const pb = r.participants.find((p) => String(p.playerId) === b)!;
      assert.equal(pa.xp, 1250);
      assert.deepEqual(
        pa.xpLines.map((l) => [l.line, l.value]),
        [
          ['Missão rank C', 750],
          ['Exploração', 500],
        ]
      );
      assert.equal(pb.xp, 100);
      const { json } = await statusOf(T(20));
      assert.deepEqual(
        json.report.sources.map((s: { label: string }) => s.label),
        ['Missão rank C', 'Exploração']
      );
    });

    await test('/status: rows estruturadas e reason, sem ids nem erros', async () => {
      const [a, b] = [await sheet(), await sheet()];
      const [na, nb] = [`Rnd ${n - 1}`, `Rnd ${n}`];
      await advOf(T(21), [a, b]);
      await addXp(T(21), { [a]: 4000, [b]: 4000 }, 'Chefe | final; para todos');
      await addItem(T(21), {
        [a]: { gil: 1500, items: [{ ...potion.ref, qty: 2 }] },
        [b]: { gil: 20 },
      });
      const { text, json } = await statusOf(T(21));
      const [xp, item] = json.entries;
      assert.equal(
        xp.summary,
        `+4.000 XP: ${na}, ${nb} — Chefe | final; para todos`
      );
      assert.deepEqual(xp.rows, [
        { who: na, xp: 4000 },
        { who: nb, xp: 4000 },
      ]);
      assert.equal(xp.reason, 'Chefe | final; para todos');
      assert.deepEqual(item.rows, [
        { who: na, gil: 1500, items: [{ name: 'Rnd potion', qty: 2 }] },
        { who: nb, gil: 20 },
      ]);
      assert.equal(item.reason, 'Saque do covil');
      for (const id of [a, b, String(potion.id)]) {
        assert.ok(!text.includes(id), 'no internal id');
      }
      assert.ok(!/xpError|lootError|itemId|playerId/.test(text));
    });

    await test('delivery: pending (com pendingSince) e partial', async () => {
      const [a, b] = [await sheet(), await sheet()];
      await advOf(T(8), [a, b]);
      await svc.finishAdventure(T(8), nar, {
        xpAll: 10,
        ledgerSeal: await seal(T(8)),
      });
      const since = new Date(Date.now() - 60_000);
      await Adventure.updateOne(
        { forumTopicId: T(8) },
        {
          $set: {
            'participants.0.xpStatus': 'pending',
            'participants.0.xpPendingSince': since,
            'rounds.0.participants.0.xpStatus': 'pending',
          },
        }
      );
      const pending = (await statusOf(T(8))).json;
      assert.equal(pending.delivery, 'pending');
      assert.equal(pending.pendingSince, since.toISOString());
      assert.equal(pending.report.participants[0].xpState, 'pending');
      await Adventure.updateOne(
        { forumTopicId: T(8) },
        {
          $set: {
            'rounds.0.participants.1.xpStatus': 'failed',
            'rounds.0.participants.1.xpError': 'segredo-interno',
          },
        }
      );
      const partial = await statusOf(T(8));
      assert.equal(partial.json.delivery, 'partial');
      assert.ok(!partial.text.includes('segredo-interno'));
    });

    await test('aventura legada sem rounds: report null, sem quebrar', async () => {
      const a = await sheet();
      await advOf(T(9), [a], {
        status: 'finished',
        finishedAt: new Date(),
        round: 1,
      });
      const { json } = await statusOf(T(9));
      assert.equal(json.status, 'finished');
      assert.equal(json.report, null);
      assert.equal(json.reportRound, null);
      assert.equal(json.delivery, 'none');
      assert.equal(json.round, 1);
      assert.deepEqual(
        (await svc.getAdventureView(T(9), { includeErrors: true }))!.rounds,
        []
      );
      // Retry on a legacy adventure with no round must not throw.
      await svc.retryFailedPayouts(T(9), nar);
    });

    await test('tópico sem aventura: exists false', async () => {
      const { json } = await statusOf(T(50));
      assert.deepEqual(json, { exists: false });
    });
  } finally {
    await cleanup();
  }
  console.log(`${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
