// Who buys in the forum shop. Pure (no database), safe for client components.

import type { IInventoryLine } from './sheetItems';

export type TShopBuyerReason = 'no-sheet' | 'many-sheets' | 'not-in-shop';

/** Answer of GET /api/embed/shop/buyer. The sheet fields are null without one. */
export interface IShopBuyer {
  id: string | null;
  name: string | null;
  gil: number | null;
  location: string | null;
  inventory: IInventoryLine[] | null;
  canBuy: boolean;
  reason: TShopBuyerReason | null;
}

/**
 * The one sheet of an account that may buy: approved, or old enough to have no
 * status. None, or more than one, is never guessed.
 */
export function pickBuyerSheet<T extends { status?: string | null }>(
  sheets: readonly T[]
): { sheet: T } | { reason: 'no-sheet' | 'many-sheets' } {
  const usable = sheets.filter((s) => !s.status || s.status === 'approved');
  if (usable.length === 0) return { reason: 'no-sheet' };
  if (usable.length > 1) return { reason: 'many-sheets' };
  return { sheet: usable[0] };
}
