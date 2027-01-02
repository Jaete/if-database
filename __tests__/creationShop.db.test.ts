/**
 * Shop of the sheet creation against the REAL database, only on temporary
 * sheets and items (`zz-shop-test`), removed before and after. Run with
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/creationShop.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

let passed = 0;
const test = async (name: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const MARK = 'zz-shop-test';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TSheet = Record<string, any>;
const admin = {
  username: 'admin-teste',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Item } = await import('../db/items/items');
  const { default: User } = await import('../db/users/users');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Roll } = await import('../db/playerProgress/creationRolls');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const svc = await import('../services/creation.service');

  const cleanup = async () => {
    const ps = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of ps) {
      await Event.deleteMany({ playerId: p._id });
      await Roll.deleteMany({ playerId: p._id });
      await Audit.deleteMany({ playerId: p._id });
    }
    await Player.deleteMany({ description: MARK });
    await Item.collection.deleteMany({ slug: /^zz-shop-test/ });
  };
  await cleanup();

  const owner = await User.findOne({ forumUserId: { $exists: true } })
    .select('username forumUserId')
    .lean<{ username: string; forumUserId: number }>();
  assert.ok(owner);

  // Copies of a real item, priced for the test.
  const model = await Item.findOne({
    kind: 'misc',
    offShop: { $ne: true },
  }).lean<Record<string, unknown>>();
  assert.ok(model, 'precisa de um item de equipamento no catálogo');
  const makeItem = async (slug: string, price: number | null) => {
    const doc: Record<string, unknown> = {
      ...model,
      name: slug,
      slug,
      price,
      packSize: null,
    };
    delete doc._id;
    // The importer keys on the source: each copy needs its own.
    doc.source = { key: `test:${slug}` };
    const made = await Item.collection.insertOne(doc);
    return String(made.insertedId);
  };
  const potion = await makeItem('zz-shop-test-potion', 2);
  const priceless = await makeItem('zz-shop-test-priceless', null);

  const kitClass = await Cls.findOne({
    edition: 2,
    'kit.creation.gil': { $gt: 10 },
  }).lean<{ _id: unknown; kit: { creation: { gil: number } } }>();
  const dragoon = await Cls.findOne({ slug: 'dragoon' }).lean();
  assert.ok(kitClass && dragoon);
  const budget = kitClass.kit.creation.gil;

  const blank = async (classId: unknown) => {
    const made = await svc.createBlankSheet(owner.forumUserId, admin);
    await Player.updateOne(
      { _id: made.id },
      { $set: { description: MARK }, $unset: { 'creation.originRoll': '' } }
    );
    await svc.saveDraft(
      made.id,
      { fields: { classId: String(classId) } },
      admin
    );
    return made.id;
  };
  const buy = (id: string, cart: { itemId: string; packs: number }[]) =>
    svc.saveDraft(id, { creation: { shop: { cart } } }, admin);
  const sheet = async (id: string) =>
    (await Player.findById(id).lean()) as TSheet;
  const unitsOf = (s: TSheet, itemId: string) =>
    (s.equipment?.inventory ?? [])
      .filter((l: { itemId: string }) => l.itemId === itemId)
      .reduce((sum: number, l: { qty: number }) => sum + l.qty, 0);

  await test('kit class: buys into the backpack once, even saving at once', async () => {
    const id = await blank(kitClass._id);
    const cart = [{ itemId: potion, packs: 3 }];
    const done = await Promise.allSettled([
      buy(id, cart),
      buy(id, cart),
      buy(id, cart),
    ]);
    assert.ok(done.some((d) => d.status === 'fulfilled'));
    const s = await sheet(id);
    assert.equal(unitsOf(s, potion), 3);
    assert.equal(s.equipment.gil, budget - 6);
    await buy(id, [{ itemId: potion, packs: 1 }]);
    const less = await sheet(id);
    assert.equal(unitsOf(less, potion), 1);
    assert.equal(less.equipment.gil, budget - 2);
  });

  await test('no negative balance and nothing without a price', async () => {
    const id = await blank(kitClass._id);
    await assert.rejects(
      buy(id, [{ itemId: potion, packs: budget }]),
      /Gil insuficiente/
    );
    await assert.rejects(
      buy(id, [{ itemId: priceless, packs: 1 }]),
      /indisponível/
    );
    const s = await sheet(id);
    assert.equal(unitsOf(s, potion), 0);
    assert.equal(s.equipment.gil, budget);
  });

  await test('rolled Gil: rolling again keeps the purchase; class change empties the cart', async () => {
    const id = await blank(dragoon._id);
    await assert.rejects(
      buy(id, [{ itemId: potion, packs: 1 }]),
      /Gil inicial/
    );
    const roll = await svc.rollStartingGil(id, admin);
    await buy(id, [{ itemId: potion, packs: 2 }]);
    await svc.rollStartingGil(id, admin);
    let s = await sheet(id);
    assert.equal(s.equipment.gil, roll.sums[0] - 4);
    const spentView = await svc.getCreation(id, admin);
    assert.ok(!spentView.issues.some((i) => /não confere/.test(i.message)));
    await svc.saveDraft(
      id,
      { fields: { classId: String(kitClass._id) } },
      admin
    );
    s = await sheet(id);
    assert.deepEqual(s.creation.shop.cart, []);
    assert.deepEqual(s.creation.shop.granted, []);
    assert.equal(unitsOf(s, potion), 0);
    assert.equal(s.equipment.gil, budget);
  });

  await test('a price change is recalculated before submitting or approving', async () => {
    const id = await blank(kitClass._id);
    await buy(id, [{ itemId: potion, packs: 2 }]);
    await Item.collection.updateOne(
      { slug: 'zz-shop-test-potion' },
      { $set: { price: 3 } }
    );
    await assert.rejects(svc.submitSheet(id, admin), /loja mudou/);
    const s = await sheet(id);
    assert.equal(s.equipment.gil, budget - 6);
    assert.equal(s.creation.shop.granted[0].price, 3);
    // Gone from the shop: refunded, and it blocks until taken out.
    await Item.collection.updateOne(
      { slug: 'zz-shop-test-potion' },
      { $set: { offShop: true } }
    );
    await assert.rejects(svc.approveSheet(id, admin), /loja mudou/);
    const gone = await sheet(id);
    assert.equal(gone.equipment.gil, budget);
    assert.equal(unitsOf(gone, potion), 0);
    const view = await svc.getCreation(id, admin);
    assert.ok(view.issues.some((i) => /saiu da loja/.test(i.message)));
    await buy(id, []);
    const after = await svc.getCreation(id, admin);
    assert.ok(!after.issues.some((i) => /saiu da loja/.test(i.message)));
  });

  await cleanup();
  console.log(`\n${passed} ok`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));
