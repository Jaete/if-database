'use client';

import { useEffect, useState } from 'react';
import { shopIdOf, type ICatalog } from '@/lib/itemCatalog';
import { packOf, readInventory } from '@/lib/sheetItems';
import {
  isPurchasable,
  PURCHASE_MAX_LINES,
  PURCHASE_MAX_PACKS,
} from '@/lib/sheetPurchase';
import type { TCart } from '@/lib/shopCart';
import { sheetSounds } from '@/lib/sheetSounds';
import { loadItemCatalog } from '../../../catalogs';
import { useStep } from '../../useStep';

/** The cart of the creation shop: kept on the draft, priced by the catalog. */
export const useShopCart = (budget: number | undefined) => {
  const { creation, data, player } = useStep();
  const [catalog, setCatalog] = useState<ICatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    loadItemCatalog()
      .then((loaded) => active && setCatalog(loaded))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const lines = data.creation.shop?.cart ?? [];
  const cart: TCart = Object.fromEntries(lines.map((l) => [l.itemId, l.packs]));
  const rows = lines.map(({ itemId, packs }) => {
    const item = catalog?.items.find((i) => i._id === itemId);
    const sold = !!item && isPurchasable(item);
    return {
      itemId,
      packs,
      pack: item ? packOf(item) : 1,
      name:
        item?.name ??
        data.creation.shop?.granted?.find((g) => g.itemId === itemId)?.name ??
        'Item fora da loja',
      sold,
      cost: sold ? packs * Number(item.price) : 0,
    };
  });
  const spent = rows.reduce((sum, r) => sum + r.cost, 0);
  const left = (budget ?? 0) - spent;

  const setPacks = (itemId: string, packs: number) => {
    if (!creation.canEdit) return;
    const had = cart[itemId] ?? 0;
    const next = Math.min(Math.max(0, Math.floor(packs)), PURCHASE_MAX_PACKS);
    if (next === had) return;
    if (next > had) {
      const price = Number(catalog?.items.find((i) => i._id === itemId)?.price);
      if (!((next - had) * price <= left)) {
        setNotice('Gil insuficiente para mais este.');
        return;
      }
      if (!had && lines.length >= PURCHASE_MAX_LINES) {
        setNotice(`No máximo ${PURCHASE_MAX_LINES} itens diferentes.`);
        return;
      }
    }
    setNotice('');
    const changed = !had
      ? [...lines, { itemId, packs: next }]
      : lines.flatMap((l) =>
          l.itemId !== itemId ? [l] : next ? [{ itemId, packs: next }] : []
        );
    creation.patch({ creation: { shop: { cart: changed } } });
    sheetSounds.play(next > had ? 'pick' : 'unpick');
  };

  /** Units the sheet carries besides what the cart already counts. */
  const have = (itemId: string) => {
    const carried = readInventory(
      (player.equipment as { inventory?: unknown } | undefined)?.inventory
    )
      .filter((l) => l.itemId === itemId && !l.refine && !l.customName)
      .reduce((sum, l) => sum + l.qty, 0);
    const bought =
      data.creation.shop?.granted?.find((g) => g.itemId === itemId)?.qty ?? 0;
    return Math.max(0, carried - bought);
  };

  const shopOfItem = (categoryId: string, fallback: string) => {
    const category = catalog?.categories.find((c) => c._id === categoryId);
    return category ? shopIdOf(category, catalog?.shops) : fallback;
  };

  return {
    catalog,
    failed,
    cart,
    rows,
    spent,
    left,
    notice,
    setPacks,
    have,
    shopOfItem,
    error: creation.error,
    saving: creation.saving,
  };
};
