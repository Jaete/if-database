/** Rules of the shop of the sheet creation. No database. */
import assert from 'node:assert/strict';
import {
  applyShopDelivery,
  cartRefusal,
  parseCreationCart,
  planCreationShop,
  sameDelivery,
  spentOf,
} from '../lib/creationShop';
import type { IShopItem } from '../lib/sheetPurchase';
import type { IItemSnapshot } from '../lib/sheetItems';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const catalog = new Map<string, IShopItem>([
  [A, { name: 'Espada', kind: 'weapon', price: 100 }],
  [B, { name: 'Flecha', kind: 'ammo', price: 5, packSize: 20 }],
  [C, { name: 'Sem preço', kind: 'gear', price: null }],
]);
const snapshots = new Map(
  [A, B].map((id) => [id, { name: id, packSize: null } as IItemSnapshot])
);

test('cart: only ids and packs; bad carts are refused', () => {
  assert.deepEqual(parseCreationCart([{ itemId: A, packs: 2, price: 0 }]), [
    { itemId: A, packs: 2 },
  ]);
  assert.deepEqual(parseCreationCart([]), []);
  for (const bad of [
    null,
    [{ itemId: 'x', packs: 1 }],
    [{ itemId: A, packs: 0 }],
    [{ itemId: A, packs: 1.5 }],
    [
      { itemId: A, packs: 1 },
      { itemId: A, packs: 1 },
    ],
  ]) {
    assert.equal(parseCreationCart(bad), null);
  }
});

test('price comes from the catalog; packs deliver units', () => {
  const plan = planCreationShop(
    [
      { itemId: A, packs: 2 },
      { itemId: B, packs: 3 },
    ],
    catalog,
    250
  );
  assert.equal(plan.total, 215);
  assert.equal(spentOf(plan.lines), 215);
  assert.equal(plan.lines[1].qty, 60);
});

test('over the budget nothing is delivered nor charged', () => {
  const plan = planCreationShop([{ itemId: A, packs: 3 }], catalog, 250);
  assert.ok(plan.over);
  assert.deepEqual(plan.lines, []);
  assert.match(
    cartRefusal([], [{ itemId: A, packs: 3 }], catalog, 250),
    /Gil insuficiente/
  );
  assert.equal(cartRefusal([], [{ itemId: A, packs: 2 }], catalog, 250), '');
  assert.match(
    cartRefusal([], [{ itemId: A, packs: 1 }], catalog, undefined),
    /Gil inicial/
  );
});

test('an item without price is not sold, but can always be taken out', () => {
  const cart = [
    { itemId: A, packs: 1 },
    { itemId: C, packs: 1 },
  ];
  assert.match(
    cartRefusal([], cart, catalog, 250),
    /indisponível na loja: Sem preço/
  );
  const plan = planCreationShop(cart, catalog, 250);
  assert.equal(plan.total, 100);
  assert.deepEqual(plan.gone, [{ itemId: C, name: 'Sem preço' }]);
  assert.equal(cartRefusal(cart, [cart[1]], catalog, 250), '');
});

test('a changed price makes the record stale', () => {
  const before = planCreationShop([{ itemId: A, packs: 1 }], catalog, 250);
  const dearer = new Map(catalog).set(A, { name: 'Espada', price: 120 });
  const after = planCreationShop([{ itemId: A, packs: 1 }], dearer, 250);
  assert.ok(!sameDelivery(before.lines, after.lines));
  assert.ok(sameDelivery(before.lines, before.lines));
  assert.equal(after.lines[0].price, 120);
});

test('backpack moves by difference and gives everything back', () => {
  const one = planCreationShop([{ itemId: B, packs: 2 }], catalog, 250).lines;
  const first = applyShopDelivery([], [], one, snapshots);
  assert.equal(first[0].qty, 40);
  // The same delivery applied again adds nothing.
  assert.equal(applyShopDelivery(first, one, one, snapshots)[0].qty, 40);
  // The staff took 30 out: giving the purchase back never goes below zero.
  const less = [{ ...first[0], qty: 10 }];
  assert.deepEqual(applyShopDelivery(less, one, [], snapshots), []);
  // A refined copy is not what was bought.
  const refined = [{ ...first[0], refine: 1 }];
  assert.deepEqual(applyShopDelivery(refined, one, [], snapshots), refined);
});

console.log(`\n${passed} testes passaram.`);
