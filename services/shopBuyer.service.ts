import PlayerModel from '../db/players/players';
import { pickBuyerSheet, type IShopBuyer } from '../lib/shopBuyer';
import { readInventory } from '../lib/sheetItems';
import { cleanLocation, unlocksShop } from '../lib/sheetLocation';

interface IRow {
  _id: unknown;
  name?: string;
  status?: string | null;
  location?: string;
  equipment?: { gil?: unknown; inventory?: unknown };
}

const NONE = {
  id: null,
  name: null,
  gil: null,
  location: null,
  inventory: null,
  canBuy: false,
} as const;

/** The sheet this forum account buys with, as the shop sees it. */
export async function getShopBuyer(forumUserId: number): Promise<IShopBuyer> {
  // An undefined owner would match every sheet without one.
  if (!Number.isInteger(forumUserId) || forumUserId <= 0) {
    return { ...NONE, reason: 'no-sheet' };
  }
  const rows = await PlayerModel.find({
    ownerForumUserId: forumUserId,
    // `null` also matches the old sheets with no status.
    status: { $in: ['approved', null] },
  })
    .select('name status location equipment.gil equipment.inventory')
    .limit(2)
    .lean<IRow[]>();
  const picked = pickBuyerSheet(rows);
  if ('reason' in picked) return { ...NONE, reason: picked.reason };

  const { sheet } = picked;
  const canBuy = unlocksShop(sheet.location);
  return {
    id: String(sheet._id),
    name: sheet.name ?? '',
    gil: Number(sheet.equipment?.gil) || 0,
    location: cleanLocation(sheet.location),
    inventory: readInventory(sheet.equipment?.inventory),
    canBuy,
    reason: canBuy ? null : 'not-in-shop',
  };
}
