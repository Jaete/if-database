/** Who buys in the forum shop and what the tab keeps. `npx tsx __tests__/shopBuyer.test.ts`. */
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { useShopPurchase } from '../hooks/useShopPurchase';
import { parseShopSet, parseShopState } from '../lib/shopBridge';
import { pickBuyerSheet } from '../lib/shopBuyer';
import { cartRows } from '../lib/shopCart';
import {
  cleanCart,
  createShopStore,
  type IKeyValueStorage,
} from '../lib/shopStorage';
import type { IItemView } from '../lib/itemCatalog';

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

const tab = (): IKeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

let made = 0;
const make = () => `zz-request-${(made += 1)}`;

test('sheet: none, one, two, approved next to a draft', () => {
  const old: { n: number; status?: string } = { n: 1 };
  const approved = { n: 2, status: 'approved' };
  const draft = { n: 3, status: 'draft' };
  assert.deepEqual(pickBuyerSheet([]), { reason: 'no-sheet' });
  assert.deepEqual(pickBuyerSheet([draft]), { reason: 'no-sheet' });
  assert.deepEqual(pickBuyerSheet([old]), { sheet: old });
  assert.deepEqual(pickBuyerSheet([old, approved]), { reason: 'many-sheets' });
  assert.deepEqual(pickBuyerSheet([draft, approved]), { sheet: approved });
});

test('cart: only item ids with whole pack counts come back', () => {
  assert.deepEqual(
    cleanCart({
      [id(1)]: 2,
      [id(2)]: 0,
      [id(3)]: 1.5,
      [id(4)]: '3',
      [id(5)]: 100000,
      [id(6)]: -1,
      nope: 1,
      __proto__x: 1,
    }),
    { [id(1)]: 2 }
  );
  for (const bad of [null, 7, 'x', [1, 2]])
    assert.deepEqual(cleanCart(bad), {});

  const storage = tab();
  const store = createShopStore(() => storage);
  storage.data.set(`ifdb-shop-cart:5:${id(9)}`, '{broken');
  assert.deepEqual(store.loadCart(5, id(9)), {});
});

test('cart: kept by account and sheet, removed when empty', () => {
  const storage = tab();
  const store = createShopStore(() => storage);
  store.saveCart(5, id(9), { [id(1)]: 2 });
  const reopened = createShopStore(() => storage);
  assert.deepEqual(reopened.loadCart(5, id(9)), { [id(1)]: 2 });
  assert.deepEqual(reopened.loadCart(6, id(9)), {});
  assert.deepEqual(reopened.loadCart(5, id(8)), {});
  reopened.saveCart(5, id(9), {});
  assert.equal(storage.data.size, 0);
});

test('cart rows: what is not sold any more is left out', () => {
  const item = (n: number, extra: object) =>
    ({ _id: id(n), name: 'x', kind: 'misc', price: 5, ...extra }) as IItemView;
  const rows = cartRows({ [id(1)]: 1, [id(2)]: 1, [id(3)]: 1 }, [
    item(1, {}),
    item(2, { price: null }),
    item(3, { kind: 'service' }),
  ]);
  assert.deepEqual(
    rows.map((r) => r.item._id),
    [id(1)]
  );
});

test('requestId: survives a remount until the server answers', () => {
  const storage = tab();
  const first = createShopStore(() => storage);
  const sent = first.requestId(id(9), make);
  // The frame is destroyed; a new one has no memory, only the tab.
  const second = createShopStore(() => storage);
  assert.equal(second.requestId(id(9), make), sent);
  second.forgetRequest(id(9));
  // Answered in another frame: the first one does not send the old id again.
  assert.notEqual(first.requestId(id(9), make), sent);
});

test('requestId: without storage it lives as long as the page', () => {
  const blocked = createShopStore(() => {
    throw new Error('blocked');
  });
  const sent = blocked.requestId(id(9), make);
  assert.equal(blocked.requestId(id(9), make), sent);
  blocked.forgetRequest(id(9));
  assert.notEqual(blocked.requestId(id(9), make), sent);

  // Readable but full: memory is what counts.
  const full = createShopStore(() => ({
    ...tab(),
    setItem: () => {
      throw new Error('quota');
    },
  }));
  const kept = full.requestId(id(9), make);
  assert.equal(full.requestId(id(9), make), kept);
});

test('emptying the cart is stored at once, even if the frame then unmounts', () => {
  const storage = tab();
  const key = `ifdb-shop-cart:7:${id(1)}`;
  storage.setItem(key, JSON.stringify({ [id(2)]: 2 }));
  Object.assign(globalThis, { window: { sessionStorage: storage } });
  // A server render runs no effect: what is stored is what `empty` wrote.
  let emptied = false;
  const once = (run: () => void) => {
    if (emptied) return;
    emptied = true;
    run();
  };
  const Probe = () => {
    const purchase = useShopPurchase({
      playerId: id(1),
      gil: 0,
      items: [],
      onBought: () => {},
      onGil: () => {},
      onRefresh: () => {},
      persist: { forumUserId: 7 },
    });
    once(purchase.empty);
    return null;
  };
  renderToString(createElement(Probe));
  assert.equal(storage.data.has(key), false);
});

test('shop messages: only item ids and pack counts in range get through', () => {
  assert.deepEqual(parseShopSet({ itemId: id(1), packs: 0 }), {
    itemId: id(1),
    packs: 0,
  });
  for (const bad of [
    { itemId: 'x', packs: 1 },
    { itemId: id(1), packs: -1 },
    { itemId: id(1), packs: 1.5 },
    { itemId: id(1), packs: 1000 },
    { itemId: id(1) },
  ]) {
    assert.equal(parseShopSet(bad), null);
  }
  assert.deepEqual(
    parseShopState({ canBuy: 'true', cart: { [id(1)]: 1, nope: 1 } }),
    { canBuy: false, cart: { [id(1)]: 1 } }
  );
});

console.log(`\n${passed} passed`);
