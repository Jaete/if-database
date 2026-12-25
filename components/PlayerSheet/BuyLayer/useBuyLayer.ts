'use client';

import { shopIdOf } from '@/lib/itemCatalog';
import { readInventory } from '@/lib/sheetItems';
import type { ISheetRefresh } from '@/hooks/useShopPurchase';
import {
  useShopCheckout,
  type ICheckoutTexts,
} from '../../ShopCheckout/useShopCheckout';
import { useLevelUp } from '../LevelUpContext';

const SHEET_TEXTS: ICheckoutTexts = {
  leave: 'Voltar à ficha',
  drop: 'Esvaziar e sair',
  loadFailed:
    'Não foi possível carregar as lojas. Volte à ficha e tente de novo.',
  moved:
    'A ficha não está mais na Torre Amarela. Nada foi cobrado: volte à ficha para ver a localização atual.',
};

/** The purchase made from this sheet: the checkout wired to the screen. */
export const useBuyLayer = (onClose: () => void, onSaved?: () => void) => {
  const { player, absorb } = useLevelUp();
  const equipment = player.equipment as
    | { gil?: number; inventory?: unknown }
    | undefined;

  // A purchase sent before may have reached the sheet: tell the forum too.
  const refresh = (data: ISheetRefresh) => {
    absorb(data);
    onSaved?.();
  };

  const checkout = useShopCheckout({
    sheet: {
      id: String(player._id),
      name: player.name ?? '',
      gil: Number(equipment?.gil) || 0,
      inventory: equipment?.inventory,
    },
    texts: SHEET_TEXTS,
    onClose,
    onBought: (bought) => {
      absorb({ player: bought.player, history: bought.history });
      onSaved?.();
    },
    onGil: (next) =>
      absorb({
        player: {
          ...player,
          equipment: { ...player.equipment, gil: next },
        },
      }),
    onRefresh: refresh,
  });

  const { catalog } = checkout;

  /** Units of the plain copy of an item the sheet carries. */
  const have = (itemId: string) =>
    readInventory(equipment?.inventory)
      .filter((l) => l.itemId === itemId && !l.refine && !l.customName)
      .reduce((sum, l) => sum + l.qty, 0);

  const shopOfItem = (categoryId: string, fallback: string) => {
    const category = catalog?.categories.find((c) => c._id === categoryId);
    return category ? shopIdOf(category, catalog?.shops) : fallback;
  };

  return { checkout, have, shopOfItem };
};
