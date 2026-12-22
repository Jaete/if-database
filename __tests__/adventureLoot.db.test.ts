/**
 * Entrega de item e gil da aventura (services/adventureLoot.service.ts)
 * contra o banco REAL, só com fichas `zz-adv-test-loot-*` (apagadas antes e
 * depois). Roda com `ALLOW_DB_TESTS=1 npx tsx __tests__/adventureLoot.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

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

const narrator = { username: 'nar-loot', forumUserId: 21, role: 'narrator' };

async function main() {
  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Item } = await import('../db/items/items');
  const { default: SheetAudit } = await import('../db/sheetAudit/sheetAudits');
  const loot = await import('../services/adventureLoot.service');
  const { readInventory } = await import('../lib/sheetItems');
  const { loadSnapshots } = await import('../services/sheetEquipment');

  const cleanups: (() => Promise<unknown>)[] = [];
  const cleanup = async () => {
    for (const fn of cleanups) await fn();
    const ps = await Player.find({ slug: /^zz-adv-test-loot-/ })
      .select('_id')
      .lean();
    const ids = ps.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: ids } });
    await SheetAudit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ slug: /^zz-adv-test-loot-/ });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }

  const find = async (query: Record<string, unknown>) => {
    const item = await Item.findOne({ offShop: { $ne: true }, ...query })
      .select('_id name')
      .lean<{ _id: Types.ObjectId; name: string }>();
    assert.ok(item, `catálogo sem item para ${JSON.stringify(query)}`);
    return { id: String(item._id), name: item.name };
  };
  const rejects = (fn: () => Promise<unknown>, pattern: RegExp) =>
    assert.rejects(fn, (e: Error) => {
      assert.equal(e.name, 'LootError');
      assert.match(e.message, pattern);
      return true;
    });

  let n = 0;
  const sheet = async (extra: Record<string, unknown> = {}) => {
    n += 1;
    const p = await Player.create({
      slug: `zz-adv-test-loot-${Date.now()}-${n}`,
      name: `Teste ${n}`,
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      level: 1,
      experience: { current: 0, nextLevel: 0 },
      ownerForumUserId: 987660000 + n,
      ownerUsername: `dono${n}`,
      status: 'approved',
      ...extra,
    });
    return String((p as unknown as { _id: Types.ObjectId })._id);
  };
  const read = (id: string) =>
    Player.findById(id).lean<{
      equipment?: { gil?: number; inventory?: unknown } | null;
      updatedAt: Date;
    }>();
  const events = (id: string) =>
    Event.find({ playerId: id, kind: 'loot' }).lean();
  const adv = new Types.ObjectId();

  try {
    await cleanup();
    const potion = await find({ kind: 'misc' });
    const sword = await find({ kind: 'weapon' });
    // The catalog has no service item: clone one under a throwaway slug.
    const template = (await Item.collection.findOne({ kind: 'misc' }))!;
    const serviceId = new Types.ObjectId();
    await Item.collection.insertOne({
      ...template,
      _id: serviceId,
      kind: 'service',
      source: { key: `zz-adv-test-loot-${Date.now()}` },
      slug: `zz-adv-test-loot-service-${Date.now()}`,
    });
    cleanups.push(() => Item.collection.deleteOne({ _id: serviceId }));
    const service = { id: String(serviceId), name: 'Serviço de teste' };
    const gone = new Types.ObjectId().toHexString();
    const base = { reason: 'Aventura: Teste', adventureId: adv };

    await test('item soma na linha existente e cria linha nova', async () => {
      const snaps = await loadSnapshots([potion.id]);
      const id = await sheet({
        equipment: {
          gil: 10,
          inventory: [
            { itemId: potion.id, snapshot: snaps.get(potion.id), qty: 2 },
          ],
        },
      });
      const res = await loot.grantAdventureLoot(
        id,
        {
          ...base,
          gil: 0,
          items: [
            { itemId: potion.id, qty: 3 },
            { itemId: sword.id, qty: 1 },
          ],
        },
        narrator
      );
      assert.equal(res.items.length, 2);
      const lines = readInventory((await read(id))!.equipment!.inventory);
      assert.equal(lines.length, 2);
      assert.equal(lines.find((l) => l.itemId === potion.id)!.qty, 5);
      assert.equal(lines.find((l) => l.itemId === sword.id)!.qty, 1);
      assert.equal((await read(id))!.equipment!.gil, 10, 'gil untouched');
    });

    await test('gil: inteiro, campo ausente e equipment nulo', async () => {
      const a = await sheet({ equipment: { gil: 100 } });
      const b = await sheet({ equipment: { backpack: 'x' } });
      const c = await sheet({ equipment: null });
      for (const id of [a, b, c]) {
        await loot.grantAdventureLoot(
          id,
          { ...base, gil: 150, items: [] },
          narrator
        );
      }
      assert.equal((await read(a))!.equipment!.gil, 250);
      assert.equal((await read(b))!.equipment!.gil, 150);
      assert.equal((await read(c))!.equipment!.gil, 150);
    });

    await test('grava evento loot com items, gil e adventureId; muda updatedAt', async () => {
      const id = await sheet({ equipment: { gil: 1 } });
      const before = (await read(id))!.updatedAt;
      await new Promise((r) => setTimeout(r, 20));
      await loot.grantAdventureLoot(
        id,
        { ...base, gil: 5, items: [{ itemId: potion.id, qty: 2 }] },
        narrator
      );
      const [ev] = await events(id);
      assert.equal((await events(id)).length, 1);
      assert.equal(ev.gil, 5);
      assert.equal(ev.items![0].qty, 2);
      assert.equal(String(ev.adventureId), String(adv));
      assert.equal(ev.byForumUserId, narrator.forumUserId);
      assert.match(ev.reason, /Aventura: Teste/);
      assert.ok((await read(id))!.updatedAt > before);
    });

    await test('item fora do catálogo: nada muda, sem evento', async () => {
      const id = await sheet({ equipment: { gil: 7 } });
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            {
              ...base,
              gil: 50,
              items: [
                { itemId: potion.id, qty: 1 },
                { itemId: gone, qty: 1 },
              ],
            },
            narrator
          ),
        /saiu do catálogo/
      );
      const doc = await read(id);
      assert.equal(doc!.equipment!.gil, 7);
      assert.equal(doc!.equipment!.inventory, undefined);
      assert.equal((await events(id)).length, 0);
    });

    await test('serviço é recusado', async () => {
      const id = await sheet();
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            { ...base, gil: 0, items: [{ itemId: service.id, qty: 1 }] },
            narrator
          ),
        /serviço/
      );
      assert.equal((await events(id)).length, 0);
    });

    await test('validação: vazio, motivo, quantidade e gil', async () => {
      const id = await sheet();
      await rejects(
        () =>
          loot.grantAdventureLoot(id, { ...base, gil: 0, items: [] }, narrator),
        /Nada a entregar/
      );
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            { ...base, reason: '  ', gil: 1, items: [] },
            narrator
          ),
        /motivo/
      );
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            { ...base, gil: 0, items: [{ itemId: potion.id, qty: 1000 }] },
            narrator
          ),
        /Quantidade/
      );
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            { ...base, gil: 2_000_000, items: [] },
            narrator
          ),
        /gil/
      );
    });

    await test('mochila cheia (300 linhas) recusa sem gravar', async () => {
      const snaps = await loadSnapshots([potion.id]);
      const snap = snaps.get(potion.id)!;
      const inventory = Array.from({ length: 300 }, (_, i) => ({
        itemId: potion.id,
        snapshot: snap,
        qty: 1,
        customName: `n${i}`,
      }));
      const id = await sheet({ equipment: { gil: 3, inventory } });
      await rejects(
        () =>
          loot.grantAdventureLoot(
            id,
            { ...base, gil: 10, items: [{ itemId: sword.id, qty: 1 }] },
            narrator
          ),
        /mochila/
      );
      assert.equal((await read(id))!.equipment!.gil, 3);
      assert.equal((await events(id)).length, 0);
    });

    await test('conflito de updatedAt é tentado de novo', async () => {
      const id = await sheet({ equipment: { gil: 10 } });
      const realUpdate = Player.updateOne.bind(Player);
      let calls = 0;
      (Player as unknown as { updateOne: unknown }).updateOne = (
        ...args: Parameters<typeof realUpdate>
      ) => {
        calls += 1;
        if (calls === 1) {
          // Someone edits the sheet between the read and the write.
          return realUpdate(
            { _id: id },
            { $set: { 'equipment.gil': 20 } }
          ).then(() => realUpdate(...args));
        }
        return realUpdate(...args);
      };
      try {
        await loot.grantAdventureLoot(
          id,
          { ...base, gil: 5, items: [] },
          narrator
        );
      } finally {
        (Player as unknown as { updateOne: unknown }).updateOne = realUpdate;
      }
      assert.equal(calls, 2);
      assert.equal((await read(id))!.equipment!.gil, 25, 'built on the reread');
      assert.equal((await events(id)).length, 1);
    });

    await test('conflito permanente falha e apaga o evento', async () => {
      const id = await sheet({ equipment: { gil: 10 } });
      const realUpdate = Player.updateOne.bind(Player);
      (Player as unknown as { updateOne: unknown }).updateOne = async () => ({
        matchedCount: 0,
      });
      try {
        await rejects(
          () =>
            loot.grantAdventureLoot(
              id,
              { ...base, gil: 5, items: [] },
              narrator
            ),
          /ficha mudou/
        );
      } finally {
        (Player as unknown as { updateOne: unknown }).updateOne = realUpdate;
      }
      assert.equal((await events(id)).length, 0);
      assert.equal((await read(id))!.equipment!.gil, 10);
    });

    await test('erro na escrita apaga o evento e propaga', async () => {
      const id = await sheet({ equipment: { gil: 10 } });
      const realUpdate = Player.updateOne.bind(Player);
      (Player as unknown as { updateOne: unknown }).updateOne = async () => {
        throw new Error('boom');
      };
      try {
        await assert.rejects(
          () =>
            loot.grantAdventureLoot(
              id,
              { ...base, gil: 5, items: [] },
              narrator
            ),
          /boom/
        );
      } finally {
        (Player as unknown as { updateOne: unknown }).updateOne = realUpdate;
      }
      assert.equal((await events(id)).length, 0);
    });

    await test('lootEventExists', async () => {
      const id = await sheet();
      const t0 = new Date(Date.now() - 1000);
      assert.equal(await loot.lootEventExists(id, adv, t0), false);
      await loot.grantAdventureLoot(
        id,
        { ...base, gil: 1, items: [] },
        narrator
      );
      assert.equal(await loot.lootEventExists(id, adv, t0), true);
      assert.equal(
        await loot.lootEventExists(id, new Types.ObjectId(), t0),
        false
      );
      assert.equal(
        await loot.lootEventExists(id, adv, new Date(Date.now() + 60_000)),
        false
      );
    });
  } finally {
    await cleanup();
  }
  console.log(`\n${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
