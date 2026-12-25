// Rules of a shop purchase made from the sheet. Pure (no database); the
// transaction lives in services/sheetPurchase.service.ts.

import { ITEM_QTY_MAX } from './adventureLedger';
import { packOf } from './sheetItems';

export const PURCHASE_MAX_LINES = 50;
export const PURCHASE_MAX_PACKS = ITEM_QTY_MAX;

export type PurchaseCode =
  | 'invalid-origin'
  | 'unauthenticated'
  | 'not-owner'
  | 'bad-request'
  | 'not-found'
  | 'sheet-not-approved'
  | 'not-in-shop'
  | 'item-unavailable'
  | 'price-changed'
  | 'insufficient-gil'
  | 'inventory-full'
  | 'quantity-limit'
  | 'sheet-changed'
  | 'request-reused'
  | 'internal';

export class PurchaseError extends Error {
  code: PurchaseCode;
  status: number;
  /** Extra fields of the response body. */
  details: Record<string, unknown>;
  constructor(
    code: PurchaseCode,
    message: string,
    status = 409,
    details: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'PurchaseError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ICartLine {
  itemId: string;
  packs: number;
}

export interface IPurchaseRequest {
  requestId: string;
  items: ICartLine[];
  /** The total the buyer saw: only used to notice a price change. */
  expectedTotal: number;
}

export interface IShopItem {
  name: string;
  kind?: string;
  price?: number | null;
  offShop?: boolean;
  packSize?: number | null;
}

export interface IPurchaseLine extends ICartLine {
  name: string;
  /** Units delivered: packs × pack size. */
  qty: number;
  /** Price of one pack. */
  price: number;
  subtotal: number;
}

const OBJECT_ID = /^[0-9a-f]{24}$/i;
export const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

const bad = (message: string) => new PurchaseError('bad-request', message, 400);

/** Only `itemId` and `packs` are read from the cart: never a price. */
export function parsePurchaseRequest(body: unknown): IPurchaseRequest {
  const raw = (body ?? {}) as Record<string, unknown>;
  if (
    typeof raw.requestId !== 'string' ||
    !REQUEST_ID.test(raw.requestId) ||
    !Array.isArray(raw.items) ||
    !Number.isSafeInteger(raw.expectedTotal) ||
    Number(raw.expectedTotal) < 0
  ) {
    throw bad('Pedido de compra inválido.');
  }
  if (raw.items.length === 0) throw bad('Escolha ao menos um item.');
  if (raw.items.length > PURCHASE_MAX_LINES) {
    throw bad(`No máximo ${PURCHASE_MAX_LINES} itens por compra.`);
  }
  const seen = new Set<string>();
  const items = raw.items.map((entry): ICartLine => {
    const line = (entry ?? {}) as Record<string, unknown>;
    const { itemId, packs } = line;
    if (typeof itemId !== 'string' || !OBJECT_ID.test(itemId)) {
      throw bad('Item inválido.');
    }
    if (seen.has(itemId.toLowerCase())) throw bad('Item repetido no pedido.');
    seen.add(itemId.toLowerCase());
    if (
      typeof packs !== 'number' ||
      !Number.isInteger(packs) ||
      packs < 1 ||
      packs > PURCHASE_MAX_PACKS
    ) {
      throw bad(`Quantidade fora do limite (1 a ${PURCHASE_MAX_PACKS}).`);
    }
    return { itemId: itemId.toLowerCase(), packs };
  });
  return {
    requestId: raw.requestId,
    items,
    expectedTotal: Number(raw.expectedTotal),
  };
}

/** In the shop, with a whole price above zero, and something one carries. */
export function isPurchasable(item: IShopItem): boolean {
  return (
    item.offShop !== true &&
    Number.isInteger(item.price) &&
    Number(item.price) > 0 &&
    item.kind !== 'event' &&
    item.kind !== 'service'
  );
}

/** Prices the cart with the catalog; refuses it whole if anything is not sold. */
export function priceCart(
  cart: readonly ICartLine[],
  catalog: ReadonlyMap<string, IShopItem>
): { lines: IPurchaseLine[]; total: number } {
  const unavailable = cart.filter((c) => {
    const item = catalog.get(c.itemId);
    return !item || !isPurchasable(item);
  });
  if (unavailable.length > 0) {
    const names = unavailable
      .map((c) => catalog.get(c.itemId)?.name)
      .filter(Boolean)
      .join(', ');
    throw new PurchaseError(
      'item-unavailable',
      `Item indisponível na loja${names ? `: ${names}` : ''}.`,
      409,
      { itemIds: unavailable.map((c) => c.itemId) }
    );
  }
  const lines = cart.map((c): IPurchaseLine => {
    const item = catalog.get(c.itemId)!;
    const price = Number(item.price);
    return {
      itemId: c.itemId,
      name: item.name,
      packs: c.packs,
      qty: c.packs * packOf({ packSize: item.packSize ?? null }),
      price,
      subtotal: price * c.packs,
    };
  });
  return { lines, total: lines.reduce((sum, l) => sum + l.subtotal, 0) };
}
