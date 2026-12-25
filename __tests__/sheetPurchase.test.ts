/** Pure rules of the shop purchase. `npx tsx __tests__/sheetPurchase.test.ts`. */
import assert from 'node:assert/strict';
import { diffSheet } from '../lib/sheetDiff';
import { cleanLocation, unlocksShop } from '../lib/sheetLocation';
import {
  isPurchasable,
  parsePurchaseRequest,
  priceCart,
  PURCHASE_MAX_LINES,
  type IShopItem,
} from '../lib/sheetPurchase';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const id = (n: number) => String(n).padStart(24, '0');
const refused = (fn: () => unknown, code: string) =>
  assert.throws(fn, (e: { code?: string }) => e.code === code);

test('location: case and extra spaces are ignored, the whole text counts', () => {
  for (const ok of [
    'Torre Amarela',
    'torre amarela',
    '  TORRE   Amarela ',
    'Torre\tAmarela\n',
  ]) {
    assert.equal(unlocksShop(ok), true, ok);
  }
  for (const no of [
    'Torre Amarela, 2º andar',
    'Na Torre Amarela',
    'TorreAmarela',
    'Torre',
    '',
    null,
    undefined,
    42,
  ]) {
    assert.equal(unlocksShop(no), false, String(no));
  }
  assert.equal(cleanLocation('  x  '), 'x');
  assert.equal(cleanLocation('a'.repeat(300)).length, 120);
  assert.equal(cleanLocation({ $ne: 1 }), '');
});

const catalog = new Map<string, IShopItem>([
  [id(1), { name: 'Poção', kind: 'misc', price: 50 }],
  [id(2), { name: 'Flechas', kind: 'ammo', price: 10, packSize: 20 }],
  [id(3), { name: 'Fora', kind: 'misc', price: 5, offShop: true }],
  [id(4), { name: 'Sem preço', kind: 'misc', price: null }],
  [id(5), { name: 'Grátis', kind: 'misc', price: 0 }],
  [id(6), { name: 'Quebrado', kind: 'misc', price: 1.5 }],
  [id(7), { name: 'Evento', kind: 'event', price: 5 }],
  [id(8), { name: 'Pousada', kind: 'service', price: 5 }],
]);

test('total: price is per pack, units are packs times the pack size', () => {
  const { lines, total } = priceCart(
    [
      { itemId: id(1), packs: 3 },
      { itemId: id(2), packs: 2 },
    ],
    catalog
  );
  assert.equal(total, 170);
  assert.deepEqual(
    lines.map((l) => [l.qty, l.subtotal]),
    [
      [3, 150],
      [40, 20],
    ]
  );
});

test('items that are not sold refuse the whole cart', () => {
  for (const n of [3, 4, 5, 6, 7, 8, 9]) {
    refused(
      () =>
        priceCart(
          [
            { itemId: id(1), packs: 1 },
            { itemId: id(n), packs: 1 },
          ],
          catalog
        ),
      'item-unavailable'
    );
  }
  assert.equal(isPurchasable(catalog.get(id(1))!), true);
});

test('request: integers, limits, no duplicates, price ignored', () => {
  const base = {
    requestId: 'abcdefgh-1',
    items: [{ itemId: id(1), packs: 1, price: 0 }],
    expectedTotal: 50,
  };
  assert.deepEqual(parsePurchaseRequest(base).items, [
    { itemId: id(1), packs: 1 },
  ]);
  const bad = [
    null,
    { ...base, requestId: 'x' },
    { ...base, items: [] },
    { ...base, expectedTotal: 1.5 },
    { ...base, expectedTotal: -1 },
    { ...base, items: [{ itemId: 'x', packs: 1 }] },
    { ...base, items: [{ itemId: id(1), packs: 0 }] },
    { ...base, items: [{ itemId: id(1), packs: 1.5 }] },
    { ...base, items: [{ itemId: id(1), packs: '1' }] },
    { ...base, items: [{ itemId: id(1), packs: 1000 }] },
    { ...base, items: [base.items[0], base.items[0]] },
    {
      ...base,
      items: Array.from({ length: PURCHASE_MAX_LINES + 1 }, (_, i) => ({
        itemId: id(i),
        packs: 1,
      })),
    },
  ];
  for (const body of bad) {
    refused(() => parsePurchaseRequest(body), 'bad-request');
  }
});

test('audit diff: location and gil labels', () => {
  const changes = diffSheet(
    { location: 'Estrada', equipment: { gil: 100 } },
    { location: 'Torre Amarela', equipment: { gil: 50 } }
  );
  assert.deepEqual(
    changes.map((c) => c.label),
    ['Localização', 'Gil']
  );
});

console.log(`\n${passed} passed`);
