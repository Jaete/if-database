// The postMessage protocol of the forum shop, between the forum page
// (loja-carrinho.js), the shop iframes of the posts and the cart iframe of the
// drawer. The cart iframe holds the only cart; everything here is what crosses
// frames, checked on arrival. Pure, so it is testable.

import type { TCart } from './shopCart';
import { cleanCart } from './shopStorage';
import { PURCHASE_MAX_PACKS } from './sheetPurchase';

const ITEM_ID = /^[0-9a-f]{24}$/i;

export interface IShopState {
  canBuy: boolean;
  cart: TCart;
}

/** `host:shop-state`, as a post's shop reads it. */
export const parseShopState = (data: Record<string, unknown>): IShopState => ({
  canBuy: data.canBuy === true,
  cart: cleanCart(data.cart),
});

/** `host:shop-set`: a pack count for one item; zero takes it out. */
export function parseShopSet(
  data: Record<string, unknown>
): { itemId: string; packs: number } | null {
  const { itemId, packs } = data;
  if (typeof itemId !== 'string' || !ITEM_ID.test(itemId)) return null;
  if (
    !Number.isInteger(packs) ||
    (packs as number) < 0 ||
    (packs as number) > PURCHASE_MAX_PACKS
  ) {
    return null;
  }
  return { itemId, packs: packs as number };
}
