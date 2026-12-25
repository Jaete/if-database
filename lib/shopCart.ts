// The cart of a shop purchase as the buyer sees it. Pure and independent of
// the character sheet; the server prices the purchase again (sheetPurchase).

import type { IItemView } from './itemCatalog';
import { packOf } from './sheetItems';
import { isPurchasable } from './sheetPurchase';

/** Packs of each item, by id. */
export type TCart = Record<string, number>;

export interface ICartRow {
  item: IItemView;
  packs: number;
  pack: number;
  /** Units delivered. */
  qty: number;
  /** Price of one pack. */
  price: number;
  cost: number;
}

export const cartRows = (
  cart: TCart,
  items: readonly IItemView[],
  prices: Record<string, number> = {}
): ICartRow[] =>
  Object.entries(cart).flatMap(([id, packs]) => {
    const item = items.find((i) => i._id === id);
    if (!item || packs <= 0) return [];
    const pack = packOf(item);
    const price = prices[id] ?? Number(item.price);
    return [
      { item, packs, pack, qty: packs * pack, price, cost: packs * price },
    ];
  });

/** Why an item is not sold here; empty when it is. */
export function lockReason(item: IItemView, shopId: string): string {
  if (item.kind === 'event' || shopId === 'shop-eventos') {
    return 'Item de evento: não se compra';
  }
  if (item.kind === 'service') return 'Serviço: combine com o narrador';
  if (!isPurchasable(item)) return 'Sem preço: a staff ainda não definiu';
  return '';
}
