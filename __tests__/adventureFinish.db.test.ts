/**
 * Finish of an adventure with the ledger (services/adventure.service.ts)
 * contra o banco REAL, só com tópicos 990000900+ e fichas `zz-adv-test-fin-*`
 * (apagados antes e depois). Roda com
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/adventureFinish.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990000900;
const TOPIC_MAX = 990001000;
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
const reject = (
  fn: () => Promise<unknown>,
  status: number,
  label: string,
  pattern?: RegExp
) =>
  assert.rejects(
    fn,
    (e: { status?: number; message?: string }) =>
      e.status === status && (!pattern || pattern.test(e.message ?? '')),
    label
  );

const admin = { username: 'adm-fin', forumUserId: 31, role: 'admin' };
const nar = { username: 'nar-fin', forumUserId: 32, role: 'narrator' };
const OWNER = 987680000;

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
  const { readInventory } = await import('../lib/sheetItems');
  const { loadSnapshots } = await import('../services/sheetEquipment');
  const { ledgerSeal } = await import('../lib/adventureLedger');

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
    const ps = await Player.find({ slug: /^zz-adv-test-fin-/ })
      .select('_id')
      .lean();
    const ids = ps.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: ids } });
    await SheetAudit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ slug: /^zz-adv-test-fin-/ });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }

  let n = 0;
  const sheet = async (extra: Record<string, unknown> = {}) => {
    n += 1;
    const p = (await Player.create({
      slug: `zz-adv-test-fin-${Date.now()}-${n}`,
      name: `Fin ${n}`,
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
  const advOf = (topic: number, ids: string[], extra = {}) =>
    Adventure.create({
      forumTopicId: topic,
      narratorForumUserId: nar.forumUserId,
      narratorUsername: nar.username,
      topicTitle: `Teste ${topic}`,
      status: 'active',
      participants: ids.map((id) => ({
        playerId: id,
        addedAt: new Date(),
        addedByForumUserId: nar.forumUserId,
      })),
      ...extra,
    });
  const raw = (topic: number) =>
    Adventure.findOne({ forumTopicId: topic }).lean<
      import('../db/adventures/adventure').IAdventure
    >();
  const part = async (topic: number, id: string) =>
    (await raw(topic))!.participants.find((p) => String(p.playerId) === id)!;
  const seal = async (topic: number) =>
    ledgerSeal((await raw(topic))!.ledger ?? []);
  const read = (id: string) =>
    Player.findById(id).lean<{
      experience: { current: number };
      equipment?: { gil?: number; inventory?: unknown } | null;
    }>();
  const xpOf = async (id: string) => (await read(id))!.experience.current;
  const grants = (id: string) =>
    Event.find({ playerId: id, kind: 'grant' }).lean();
  const lootEvents = (id: string) =>
    Event.find({ playerId: id, kind: 'loot' }).lean();
  let post = 1000;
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
        recipients: Object.entries(who).map(([playerId, v]) => ({
          playerId,
          ...v,
        })),
      },
      { forumPostId: (post += 1) }
    );

  try {
    await cleanup();
    await svc.ensureIndexes();
    const found = async (kind: string) => {
      const item = await Item.findOne({ offShop: { $ne: true }, kind })
        .select('_id name')
        .lean<{ _id: Types.ObjectId; name: string }>();
      assert.ok(item, `catálogo sem item ${kind}`);
      return { itemId: String(item._id), name: item.name };
    };
    const potion = await found('misc');
    const sword = await found('weapon');
    // Throwaway catalog item, deleted on purpose to make a delivery fail.
    const template = (await Item.collection.findOne({ kind: 'misc' }))!;
    const ghostId = new Types.ObjectId();
    const ghostDoc = {
      ...template,
      _id: ghostId,
      source: { key: `zz-adv-test-fin-${Date.now()}` },
      slug: `zz-adv-test-fin-ghost-${Date.now()}`,
    };
    await Item.collection.insertOne(ghostDoc);
    cleanups.push(() => Item.collection.deleteOne({ _id: ghostId }));
    const ghost = { itemId: String(ghostId), name: 'Fantasma', qty: 1 };

    await test('XP da ficha = recibo + lançamentos + bônus, com as linhas no diário', async () => {
      const [a, b] = [await sheet(), await sheet()];
      await advOf(T(1), [a, b]);
      await addXp(T(1), { [a]: 100, [b]: 50 }, 'Chefe derrotado');
      const summary = await svc.finishAdventure(T(1), nar, {
        xpAll: 300,
        bonus: { [a]: { xp: 25, reason: 'Heroísmo' } },
        ledgerSeal: await seal(T(1)),
        receiptLabel: 'Missão rank B',
      });
      assert.equal(summary.failed, 0);
      assert.equal(await xpOf(a), 425);
      assert.equal(await xpOf(b), 350);
      const [ev] = await grants(a);
      assert.deepEqual(
        ev.lines?.map((l) => [l.line, l.value]),
        [
          ['Missão rank B', 300],
          ['Chefe derrotado', 100],
          ['Heroísmo', 25],
        ]
      );
      assert.equal(ev.reason, 'Aventura: Teste ' + T(1));
      const pa = await part(T(1), a);
      assert.equal(pa.xpAwarded, 425);
      assert.equal(pa.xpStatus, 'granted');
      assert.equal(pa.lootStatus, undefined, 'no loot: no loot status');
      assert.equal(summary.lines.find((l) => l.playerId === a)!.xp, 425);
      // Ledger settled in round 1, round counter bumped.
      const doc = (await raw(T(1)))!;
      assert.equal(doc.status, 'finished');
      assert.equal(doc.round, 1);
      assert.ok(
        doc.ledger!.every((e) => e.status === 'settled' && e.settledRound === 1)
      );
    });

    await test('itens e gil: soma na linha, cria linha, gil int/ausente/equipment nulo', async () => {
      const snaps = await loadSnapshots([potion.itemId]);
      const a = await sheet({
        equipment: {
          gil: 100,
          inventory: [
            {
              itemId: potion.itemId,
              snapshot: snaps.get(potion.itemId),
              qty: 2,
            },
          ],
        },
      });
      const b = await sheet({ equipment: { backpack: 'x' } });
      const c = await sheet({ equipment: null });
      const d = await sheet();
      await advOf(T(2), [a, b, c, d]);
      await addItem(T(2), {
        [a]: {
          gil: 40,
          items: [
            { ...potion, qty: 3 },
            { ...sword, qty: 1 },
          ],
        },
        [b]: { gil: 10 },
        [c]: { gil: 5 },
      });
      const summary = await svc.finishAdventure(T(2), nar, {
        xpAll: 0,
        gilAll: 100,
        gilOverrides: { [c]: 0, [d]: 0 },
        ledgerSeal: await seal(T(2)),
      });
      assert.equal(summary.failed, 0);
      const ra = await read(a);
      assert.equal(ra!.equipment!.gil, 240);
      const lines = readInventory(ra!.equipment!.inventory);
      assert.equal(lines.length, 2);
      assert.equal(lines.find((l) => l.itemId === potion.itemId)!.qty, 5);
      assert.equal(lines.find((l) => l.itemId === sword.itemId)!.qty, 1);
      assert.equal((await read(b))!.equipment!.gil, 110);
      assert.equal(
        (await read(c))!.equipment!.gil,
        5,
        'override replaces mission gil'
      );
      assert.equal((await read(d))!.equipment, undefined, 'nothing for d');
      assert.equal((await part(T(2), d)).lootStatus, undefined);
      const pa = await part(T(2), a);
      assert.equal(pa.lootStatus, 'granted');
      assert.equal(pa.gilAwarded, 140);
      assert.equal(pa.itemsAwarded!.length, 2);
      const line = summary.lines.find((l) => l.playerId === a)!;
      assert.equal(line.lootStatus, 'granted');
      assert.equal(line.gil, 140);
      assert.equal(line.items!.length, 2);
      assert.equal((await lootEvents(a)).length, 1);
      assert.equal(await xpOf(a), 0);
    });

    await test('selo divergente: 409 e nada é pago', async () => {
      const a = await sheet();
      await advOf(T(3), [a]);
      await addXp(T(3), { [a]: 10 }, 'Primeiro');
      const old = await seal(T(3));
      await addXp(T(3), { [a]: 20 }, 'Segundo');
      await reject(
        () => svc.finishAdventure(T(3), nar, { xpAll: 500, ledgerSeal: old }),
        409,
        'changed',
        /lançamentos mudaram/
      );
      assert.equal(await xpOf(a), 0);
      const doc = (await raw(T(3)))!;
      assert.equal(doc.status, 'active');
      assert.ok(doc.ledger!.every((e) => e.status === 'open'));
      assert.equal(doc.participants[0].xpStatus, undefined);
      // With the current seal it pays 500 + 10 + 20.
      await svc.finishAdventure(T(3), nar, {
        xpAll: 500,
        ledgerSeal: await seal(T(3)),
      });
      assert.equal(await xpOf(a), 530);
    });

    await test('dois finalizar em paralelo: só um paga', async () => {
      const a = await sheet();
      await advOf(T(4), [a]);
      await addXp(T(4), { [a]: 10 }, 'Item');
      const body = { xpAll: 100, ledgerSeal: await seal(T(4)) };
      const results = await Promise.allSettled([
        svc.finishAdventure(T(4), nar, body),
        svc.finishAdventure(T(4), nar, body),
        svc.finishAdventure(T(4), admin, body),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      for (const r of results) {
        if (r.status === 'rejected') assert.equal(r.reason.status, 409);
      }
      assert.equal(await xpOf(a), 110);
      assert.equal((await grants(a)).length, 1);
    });

    await test('entradas inválidas: 400 e nada é pago', async () => {
      const a = await sheet();
      const other = await sheet();
      await advOf(T(5), [a]);
      const s = await seal(T(5));
      const bad: [string, Record<string, unknown>][] = [
        ['bônus sem motivo', { bonus: { [a]: { xp: 5, reason: ' ' } } }],
        ['bônus fora do grupo', { bonus: { [other]: { xp: 5, reason: 'x' } } }],
        [
          'motivo longo',
          { bonus: { [a]: { xp: 5, reason: 'x'.repeat(121) } } },
        ],
        ['gil negativo', { gilAll: -1 }],
        ['gil acima do teto', { gilAll: 1_000_001 }],
        ['gil individual fora do grupo', { gilOverrides: { [other]: 1 } }],
        ['selo ausente', { ledgerSeal: undefined }],
        [
          'total de XP acima do teto',
          { xpAll: 1_000_000, bonus: { [a]: { xp: 1, reason: 'x' } } },
        ],
      ];
      for (const [label, extra] of bad) {
        await reject(
          () =>
            svc.finishAdventure(T(5), nar, {
              xpAll: 10,
              ledgerSeal: s,
              ...extra,
            } as never),
          400,
          label
        );
      }
      assert.equal((await raw(T(5)))!.status, 'active');
      assert.equal(await xpOf(a), 0);
    });

    await test('quem finaliza não pode ser dono de ficha do grupo (403)', async () => {
      const mine = await sheet({ ownerForumUserId: nar.forumUserId });
      const other = await sheet();
      await advOf(T(6), [mine, other]);
      const body = { xpAll: 10, ledgerSeal: '' };
      await reject(() => svc.finishAdventure(T(6), nar, body), 403, 'narrator');
      await reject(
        () =>
          svc.finishAdventure(
            T(6),
            { ...admin, forumUserId: nar.forumUserId },
            body
          ),
        403,
        'admin who owns it'
      );
      assert.equal((await raw(T(6)))!.status, 'active');
      assert.equal(await xpOf(other), 0);
      // Another staff member who owns nothing there may finish it.
      await svc.finishAdventure(T(6), admin, body);
      assert.equal(await xpOf(mine), 10);
    });

    await test('item que falha: loot failed, XP segue; reabrir 409; restaurar + retry paga UMA vez', async () => {
      const a = await sheet();
      await advOf(T(7), [a]);
      await addItem(T(7), { [a]: { items: [{ ...ghost }], gil: 7 } });
      await Item.collection.deleteOne({ _id: ghostId });
      const summary = await svc.finishAdventure(T(7), nar, {
        xpAll: 80,
        ledgerSeal: await seal(T(7)),
      });
      const line = summary.lines[0];
      assert.equal(line.status, 'granted');
      assert.equal(line.lootStatus, 'failed');
      assert.match(line.lootError ?? '', /saiu do catálogo/);
      assert.equal(summary.failed, 1);
      assert.equal(await xpOf(a), 80);
      assert.equal((await part(T(7), a)).lootStatus, 'failed');
      assert.equal((await lootEvents(a)).length, 0);
      assert.equal((await read(a))!.equipment, undefined);

      await reject(
        () => svc.reopenAdventure(T(7), admin),
        409,
        'reopen',
        /falharam/
      );

      // Still missing: the retry fails again and the XP is not paid twice.
      const again = await svc.retryFailedPayouts(T(7), nar);
      assert.equal(again.lines[0].lootStatus, 'failed');
      assert.equal(await xpOf(a), 80);

      await Item.collection.insertOne(ghostDoc);
      const fixed = await svc.retryFailedPayouts(T(7), nar);
      assert.equal(fixed.lines.length, 1);
      assert.equal(fixed.lines[0].lootStatus, 'granted');
      assert.equal(fixed.failed, 0);
      const doc = await read(a);
      assert.equal(doc!.equipment!.gil, 7);
      assert.equal(readInventory(doc!.equipment!.inventory)[0].qty, 1);
      assert.equal(await xpOf(a), 80);
      assert.equal((await svc.retryFailedPayouts(T(7), nar)).lines.length, 0);
      assert.equal((await read(a))!.equipment!.gil, 7, 'paid once');
      assert.equal((await lootEvents(a)).length, 1);
      assert.equal((await svc.reopenAdventure(T(7), admin)).status, 'active');
    });

    await test('pending velho: com evento só marca; sem evento entrega', async () => {
      const old = new Date(Date.now() - svc.STALE_PENDING_MS - 60_000);
      const [withEvent, without] = [await sheet(), await sheet()];
      for (const [topic, id] of [
        [T(8), withEvent],
        [T(9), without],
      ] as const) {
        await advOf(topic, [id], {
          status: 'finished',
          finishedAt: old,
          round: 1,
        });
        await Adventure.updateOne(
          { forumTopicId: topic },
          {
            $set: {
              'participants.0.xpAwarded': 0,
              'participants.0.xpStatus': 'granted',
              'participants.0.gilAwarded': 5,
              'participants.0.itemsAwarded': [{ ...potion, qty: 1 }],
              'participants.0.lootStatus': 'pending',
              'participants.0.lootPendingSince': old,
            },
          }
        );
      }
      const advId = (await raw(T(8)))!._id;
      await Event.create({
        playerId: withEvent,
        kind: 'loot',
        reason: 'Aventura: já entregue',
        adventureId: advId,
        byUsername: nar.username,
        byForumUserId: nar.forumUserId,
        at: new Date(),
      });
      const marked = await svc.retryFailedPayouts(T(8), nar);
      assert.equal(marked.lines[0].lootStatus, 'granted');
      assert.equal((await part(T(8), withEvent)).lootStatus, 'granted');
      assert.equal(
        (await read(withEvent))!.equipment,
        undefined,
        'nothing delivered twice'
      );

      const paid = await svc.retryFailedPayouts(T(9), nar);
      assert.equal(paid.lines[0].lootStatus, 'granted');
      assert.equal((await read(without))!.equipment!.gil, 5);
      assert.equal((await lootEvents(without)).length, 1);
    });

    await test('reabrir + novo lançamento + finalizar paga só o novo e o recibo novo', async () => {
      const a = await sheet();
      await advOf(T(10), [a]);
      await addXp(T(10), { [a]: 10 }, 'Antes');
      await addItem(T(10), { [a]: { items: [{ ...potion, qty: 1 }] } });
      await svc.finishAdventure(T(10), nar, {
        xpAll: 100,
        gilAll: 50,
        ledgerSeal: await seal(T(10)),
      });
      assert.equal(await xpOf(a), 110);
      assert.equal((await read(a))!.equipment!.gil, 50);
      assert.equal((await part(T(10), a)).lootStatus, 'granted');

      await svc.reopenAdventure(T(10), admin);
      await addXp(T(10), { [a]: 20 }, 'Depois');
      // Settled entries are not in the seal: only the new one counts.
      assert.equal((await seal(T(10))).split(',').length, 1);
      await svc.finishAdventure(T(10), nar, {
        xpAll: 5,
        ledgerSeal: await seal(T(10)),
      });
      assert.equal(await xpOf(a), 135, '110 + 5 + 20');
      const evs = await grants(a);
      assert.equal(evs.length, 2);
      const second = evs.find((e) => e.amount === 25)!;
      assert.deepEqual(
        second.lines?.map((l) => [l.line, l.value]),
        [
          ['Recibo da aventura', 5],
          ['Depois', 20],
        ]
      );
      const doc = await read(a);
      assert.equal(doc!.equipment!.gil, 50, 'no gil in round 2');
      assert.equal(
        readInventory(doc!.equipment!.inventory)[0].qty,
        1,
        'item not repaid'
      );
      const pa = await part(T(10), a);
      assert.equal(pa.xpAwarded, 25);
      assert.equal(pa.lootStatus, undefined, 'round 2 does not inherit loot');
      assert.equal(pa.gilAwarded, undefined);
      assert.equal(pa.itemsAwarded?.length ?? 0, 0);
      const full = (await raw(T(10)))!;
      assert.equal(full.round, 2);
      assert.deepEqual(
        full.ledger!.map((e) => [e.reason ?? 'item', e.settledRound]),
        [
          ['Antes', 1],
          ['item', 1],
          ['Depois', 2],
        ]
      );
    });

    await test('o log "finish" é gravado com o resultado por ficha', async () => {
      const logs = await Log.find({
        forumTopicId: T(2),
        action: 'finish',
      }).lean();
      assert.equal(logs.length, 1);
      assert.equal(logs[0].via, 'embed');
      assert.equal(logs[0].byForumUserId, nar.forumUserId);
      const changes = logs[0].changes as {
        field: string;
        after: { status: string; xp: number; gil?: number; items?: unknown[] };
      }[];
      // One change for the round itself, then one per sheet.
      assert.equal(changes.filter((c) => c.field === 'round').length, 1);
      assert.equal(
        changes.filter((c) => c.field.startsWith('sheet:')).length,
        4
      );
      const withItems = changes.find((c) => c.after.items);
      assert.equal(withItems!.after.gil, 140);
      assert.equal(withItems!.after.status, 'granted');
      assert.equal(
        await Log.countDocuments({ forumTopicId: T(10), action: 'finish' }),
        2
      );
    });

    await test('retry em paralelo depois de falha de loot: XP, itens e gil saem UMA vez', async () => {
      const [a, b] = [await sheet(), await sheet()];
      await advOf(T(11), [a, b]);
      await addItem(T(11), {
        [a]: { items: [{ ...ghost }], gil: 7 },
        [b]: { items: [{ ...ghost }], gil: 9 },
      });
      await Item.collection.deleteOne({ _id: ghostId });
      const summary = await svc.finishAdventure(T(11), nar, {
        xpAll: 80,
        ledgerSeal: await seal(T(11)),
      });
      assert.equal(summary.failed, 2);
      await Item.collection.insertOne(ghostDoc);
      await Promise.all([
        svc.retryFailedPayouts(T(11), nar),
        svc.retryFailedPayouts(T(11), nar),
        svc.retryFailedPayouts(T(11), nar),
      ]);
      for (const [id, gil] of [
        [a, 7],
        [b, 9],
      ] as const) {
        const doc = await read(id);
        assert.equal(doc!.equipment!.gil, gil, 'gil once');
        assert.equal(readInventory(doc!.equipment!.inventory)[0].qty, 1);
        assert.equal((await lootEvents(id)).length, 1);
        assert.equal(await xpOf(id), 80, 'xp once');
        assert.equal((await grants(id)).length, 1);
        assert.equal((await part(T(11), id)).lootStatus, 'granted');
      }
      await Item.collection.deleteOne({ _id: ghostId });
    });

    await test('mochila no limite: loot falha com mensagem que diz a ficha e como resolver', async () => {
      const a = await sheet();
      const snapshots = await loadSnapshots([potion.itemId]);
      const { addToInventory } = await import('../lib/sheetItems');
      const full = addToInventory([], {
        itemId: potion.itemId,
        snapshot: snapshots.get(potion.itemId)!,
        qty: 999_999,
      });
      await Player.updateOne(
        { _id: a },
        { $set: { equipment: { inventory: full } } }
      );
      await advOf(T(12), [a]);
      await addItem(T(12), { [a]: { items: [{ ...potion, qty: 2 }] } });
      const summary = await svc.finishAdventure(T(12), nar, {
        xpAll: 10,
        ledgerSeal: await seal(T(12)),
      });
      assert.equal(summary.lines[0].lootStatus, 'failed');
      const msg = summary.lines[0].lootError ?? '';
      assert.match(msg, /Fin \d+/);
      assert.match(msg, /999999/);
      assert.match(msg, /Reenviar/);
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
