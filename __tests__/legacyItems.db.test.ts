/**
 * Conversão do texto de itens das fichas antigas contra o banco REAL, só em
 * fichas temporárias (`description: 'zz-legacyitems-test'`). Lê o catálogo
 * (nunca o altera). Roda com `ALLOW_DB_TESTS=1 npm run test:legacyitems:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const MARK = 'zz-legacyitems-test';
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

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const { default: Item } = await import('../db/items/items');
  const { convertAll } = await import('../services/legacyItemsConvert');
  const { readSlot, readInventory } = await import('../lib/sheetItems');

  const ids: string[] = [];
  const cleanup = async () => {
    const found = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of found) ids.push(String(p._id));
    await Audit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ description: MARK });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  const one = async (query: Record<string, unknown>) => {
    const item = await Item.findOne({
      offShop: { $ne: true },
      ...query,
    }).lean<{ _id: unknown; name: string }>();
    assert.ok(item, `catálogo sem item para ${JSON.stringify(query)}`);
    return { id: String(item._id), name: item.name };
  };
  // Nome único no catálogo, para o leitor casar com 100%.
  const unique = async (query: Record<string, unknown>) => {
    const all = await Item.find({ offShop: { $ne: true }, ...query })
      .limit(40)
      .lean<{ _id: unknown; name: string }[]>();
    for (const i of all) {
      if ((await Item.countDocuments({ name: i.name })) === 1) {
        return { id: String(i._id), name: i.name };
      }
    }
    throw new Error('sem item de nome único');
  };
  const sword = await unique({
    kind: 'weapon',
    twoHanded: false,
    slots: 'hand',
    name: /^[A-Za-z]+( [A-Za-z]+)?$/,
  });
  const potion = await unique({
    kind: 'consumable',
    name: /^[A-Za-z]+( [A-Za-z]+)?$/,
  });
  const other = await one({ kind: 'weapon', _id: { $ne: sword.id } });

  const make = async (equipment: Record<string, unknown>) => {
    const p = await Player.create({
      slug: `zz-legacy-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: 'Teste Legado',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      description: MARK,
      level: 1,
      equipment,
    } as never);
    const id = String((p as unknown as { _id: unknown })._id);
    ids.push(id);
    return id;
  };
  const stored = async (id: string) =>
    (
      (await Player.findById(id).lean()) as unknown as {
        equipment: Record<string, unknown>;
      }
    ).equipment;

  try {
    const a = await make({
      hand: `Arma: ${sword.name}`,
      backpack: `${potion.name} x3; Diário velho de capa preta`,
    });
    const b = await make({
      hand: { itemId: other.id, snapshot: { name: other.name }, refine: 0 },
      backpack: `${sword.name}; ${potion.name} x2`,
    });
    const c = await make({
      backpack: `${potion.name} x3; Diário velho de capa preta`,
    });
    // Já tem a poção com a mesma quantidade: só sai do texto.
    await convertAll({ apply: true, playerIds: [c] });
    const c1 = await stored(c);
    // Segunda ficha igual, com a poção já no inventário.
    const d = await make({
      backpack: `${potion.name} x3; Diário velho de capa preta`,
      inventory: readInventory(c1.inventory),
    });

    await test('converts: slot, inventory, text left over', async () => {
      const [r] = await convertAll({ apply: true, playerIds: [a] });
      assert.equal(r.status, 'applied');
      const eq = await stored(a);
      assert.equal(readSlot(eq.hand).kind, 'copy');
      assert.equal(readInventory(eq.inventory)[0].qty, 3);
      assert.equal(eq.backpack, 'Diário velho de capa preta');
    });

    await test('never overwrites an occupied slot', async () => {
      await convertAll({ apply: true, playerIds: [b] });
      const eq = await stored(b);
      const hand = readSlot(eq.hand);
      assert.equal(hand.kind === 'copy' && hand.copy.itemId, other.id);
      assert.equal(
        readInventory(eq.inventory).find((l) => l.itemId === sword.id),
        undefined
      );
      assert.match(String(eq.backpack), new RegExp(sword.name));
    });

    await test('does not duplicate what the sheet already has', async () => {
      const before = await stored(d);
      const [r] = await convertAll({ apply: true, playerIds: [d] });
      const eq = await stored(d);
      assert.equal(readInventory(eq.inventory).length, 1);
      assert.equal(readInventory(eq.inventory)[0].qty, 3);
      assert.equal(readInventory(before.inventory)[0].qty, 3);
      assert.equal(r.alreadyThere.length, 1);
      assert.equal(eq.backpack, 'Diário velho de capa preta');
    });

    await test('second run changes nothing', async () => {
      const rs = await convertAll({ apply: true, playerIds: ids });
      assert.ok(
        rs.every((r) => !r.changed),
        JSON.stringify(rs)
      );
    });

    await test('audit records one entry per converted sheet', async () => {
      const entries = await Audit.find({
        playerId: a,
        via: 'legacy-items-convert',
      }).lean<{ actor: { username: string }; changes: unknown[] }[]>();
      assert.equal(entries.length, 1);
      assert.equal(entries[0].actor.username, 'Conversão de itens');
      assert.ok(entries[0].changes.length > 0);
    });
  } finally {
    await cleanup();
    console.log(`\n${passed} testes passaram`);
    process.exit(process.exitCode ?? 0);
  }
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
