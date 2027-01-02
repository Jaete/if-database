/**
 * The shop of the sheet creation, as pure rules: what the cart costs, what it
 * puts in the backpack and what is left of the starting Gil. The stored cart is
 * what the player wants; `granted` is what was actually delivered and charged,
 * always `gil = budget - spentOf(granted)`.
 */

import {
  isPurchasable,
  PURCHASE_MAX_LINES,
  PURCHASE_MAX_PACKS,
  type ICartLine,
  type IShopItem,
} from './sheetPurchase';
import {
  addToInventory,
  lineKey,
  packOf,
  setLineQty,
  type IInventoryLine,
  type IItemSnapshot,
} from './sheetItems';

export interface IShopDelivery {
  itemId: string;
  name: string;
  packs: number;
  /** Units in the backpack. */
  qty: number;
  /** Price of one pack. */
  price: number;
}

export interface IShopPlan {
  /** Empty when the cart does not fit the budget. */
  lines: IShopDelivery[];
  /** Cost of everything in the cart that is still sold. */
  total: number;
  over: boolean;
  /** Cart lines no longer sold, with the name when the item still exists. */
  gone: { itemId: string; name?: string }[];
}

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** Only `itemId` and `packs` are read: never a price. `null` if invalid. */
export function parseCreationCart(raw: unknown): ICartLine[] | null {
  if (!Array.isArray(raw) || raw.length > PURCHASE_MAX_LINES) return null;
  const seen = new Set<string>();
  const out: ICartLine[] = [];
  for (const entry of raw) {
    const line = (entry ?? {}) as Record<string, unknown>;
    const { itemId, packs } = line;
    if (typeof itemId !== 'string' || !OBJECT_ID.test(itemId)) return null;
    const id = itemId.toLowerCase();
    if (
      seen.has(id) ||
      typeof packs !== 'number' ||
      !Number.isInteger(packs) ||
      packs < 1 ||
      packs > PURCHASE_MAX_PACKS
    ) {
      return null;
    }
    seen.add(id);
    out.push({ itemId: id, packs });
  }
  return out;
}

export const spentOf = (
  granted: readonly IShopDelivery[] | undefined
): number => (granted ?? []).reduce((sum, l) => sum + l.price * l.packs, 0);

/** Prices the cart with the catalog. Without a budget nothing is delivered. */
export function planCreationShop(
  cart: readonly ICartLine[],
  catalog: ReadonlyMap<string, IShopItem>,
  budget: number | undefined
): IShopPlan {
  const lines: IShopDelivery[] = [];
  const gone: IShopPlan['gone'] = [];
  for (const { itemId, packs } of cart) {
    const item = catalog.get(itemId);
    if (!item || !isPurchasable(item)) {
      gone.push({ itemId, ...(item ? { name: item.name } : {}) });
      continue;
    }
    lines.push({
      itemId,
      name: item.name,
      packs,
      qty: packs * packOf({ packSize: item.packSize ?? null }),
      price: Number(item.price),
    });
  }
  const total = spentOf(lines);
  const over = total > (budget ?? 0);
  return { lines: over ? [] : lines, total, over, gone };
}

/**
 * Why a new cart is refused; empty when it is accepted. Taking things out is
 * always accepted, even with an item that left the shop still in the cart.
 */
export function cartRefusal(
  before: readonly ICartLine[],
  after: readonly ICartLine[],
  catalog: ReadonlyMap<string, IShopItem>,
  budget: number | undefined
): string {
  const had = new Map(before.map((l) => [l.itemId, l.packs]));
  const raised = after.filter((l) => l.packs > (had.get(l.itemId) ?? 0));
  if (!raised.length) return '';
  if (budget === undefined) {
    return 'A ficha ainda não tem o Gil inicial para gastar.';
  }
  const plan = planCreationShop(after, catalog, budget);
  const refused = plan.gone.find((g) =>
    raised.some((l) => l.itemId === g.itemId)
  );
  if (refused) {
    return `Item indisponível na loja${refused.name ? `: ${refused.name}` : ''}.`;
  }
  if (plan.over) {
    return `Gil insuficiente: o carrinho custa ${plan.total} e o inicial é ${budget}.`;
  }
  return '';
}

export const sameDelivery = (
  a: readonly IShopDelivery[] | undefined,
  b: readonly IShopDelivery[]
) => {
  const key = (list: readonly IShopDelivery[]) =>
    list
      .map((l) => `${l.itemId}:${l.packs}:${l.qty}:${l.price}`)
      .sort()
      .join('|');
  return key(a ?? []) === key(b);
};

/**
 * Moves the backpack from what was delivered to what is delivered now, by the
 * difference of each item: what the staff took out stays out, and a copy they
 * refined or renamed is never removed.
 */
export function applyShopDelivery(
  inventory: IInventoryLine[],
  before: readonly IShopDelivery[],
  after: readonly IShopDelivery[],
  snapshots: ReadonlyMap<string, IItemSnapshot>
): IInventoryLine[] {
  const qtyOf = (list: readonly IShopDelivery[], id: string) =>
    list.find((l) => l.itemId === id)?.qty ?? 0;
  let next = inventory;
  for (const itemId of new Set([...before, ...after].map((l) => l.itemId))) {
    const delta = qtyOf(after, itemId) - qtyOf(before, itemId);
    const snapshot = snapshots.get(itemId);
    if (delta > 0 && snapshot) {
      next = addToInventory(next, { itemId, snapshot, qty: delta });
    } else if (delta < 0) {
      const key = lineKey({ itemId });
      const line = next.find((l) => lineKey(l) === key);
      if (!line) continue;
      next =
        line.qty <= -delta
          ? next.filter((l) => lineKey(l) !== key)
          : setLineQty(next, key, line.qty + delta);
    }
  }
  return next;
}

/** "2× Poção de Cura (50 gil), Adaga (2 gil)", for the reviews. */
export const deliveryText = (
  granted: readonly IShopDelivery[] | undefined
): string =>
  (granted ?? [])
    .map(
      (l) =>
        `${l.qty > 1 ? `${l.qty}× ` : ''}${l.name} (${l.price * l.packs} gil)`
    )
    .join(', ');
