// What a shop purchase keeps in the browser tab: the cart (ids and pack counts,
// never prices) and the id of a payment whose answer never came. The storage is
// injected, so this is testable without a browser.

import type { TCart } from './shopCart';
import { PURCHASE_MAX_PACKS, REQUEST_ID } from './sheetPurchase';

export interface IKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const ITEM_ID = /^[0-9a-f]{24}$/i;

const cartKey = (forumUserId: number, playerId: string) =>
  `ifdb-shop-cart:${forumUserId}:${playerId}`;
const requestKey = (playerId: string) => `ifdb-shop-request:${playerId}`;

/** Drops whatever is not an item id with a whole pack count in range. */
export function cleanCart(value: unknown): TCart {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cart: TCart = {};
  for (const [id, packs] of Object.entries(value)) {
    if (
      ITEM_ID.test(id) &&
      Number.isInteger(packs) &&
      (packs as number) > 0 &&
      (packs as number) <= PURCHASE_MAX_PACKS
    ) {
      cart[id] = packs as number;
    }
  }
  return cart;
}

/**
 * `getStorage` may throw (server render, blocked storage): the values then live
 * in memory, for as long as the page does.
 */
export function createShopStore(getStorage: () => IKeyValueStorage) {
  const memory = new Map<string, string>();
  /** Keys the storage refused to write: memory is the truth for them. */
  const unstored = new Set<string>();

  // The storage comes first: another frame of the tab may have changed it.
  const read = (key: string): string | null => {
    if (!unstored.has(key)) {
      try {
        return getStorage().getItem(key);
      } catch {
        // Unreadable storage: fall back to memory.
      }
    }
    return memory.get(key) ?? null;
  };
  const write = (key: string, value: string) => {
    memory.set(key, value);
    try {
      getStorage().setItem(key, value);
      unstored.delete(key);
    } catch {
      unstored.add(key);
    }
  };
  const remove = (key: string) => {
    memory.delete(key);
    try {
      getStorage().removeItem(key);
      unstored.delete(key);
    } catch {
      unstored.add(key);
    }
  };

  return {
    loadCart(forumUserId: number, playerId: string): TCart {
      try {
        const raw = read(cartKey(forumUserId, playerId));
        return raw ? cleanCart(JSON.parse(raw)) : {};
      } catch {
        return {};
      }
    },
    saveCart(forumUserId: number, playerId: string, cart: TCart) {
      const key = cartKey(forumUserId, playerId);
      const clean = cleanCart(cart);
      if (Object.keys(clean).length) write(key, JSON.stringify(clean));
      else remove(key);
    },
    /** The unanswered id of this sheet, or a new one that is kept from now. */
    requestId(playerId: string, make: () => string): string {
      const key = requestKey(playerId);
      const kept = read(key);
      const id = kept && REQUEST_ID.test(kept) ? kept : make();
      write(key, id);
      return id;
    },
    forgetRequest(playerId: string) {
      remove(requestKey(playerId));
    },
  };
}

export const shopStore = createShopStore(() => window.sessionStorage);
