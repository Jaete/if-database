'use client';

import { useEffect, useRef, useState } from 'react';
import { shopIdOf, type ICatalog } from '@/lib/itemCatalog';
import { readInventory } from '@/lib/sheetItems';
import {
  useShopPurchase,
  type IPurchaseDone,
  type ISheetRefresh,
} from '@/hooks/useShopPurchase';
import { loadItemCatalog } from '../catalogs';
import { useLevelUp } from '../LevelUpContext';

export type TBuyStep = 'shop' | 'confirm' | 'receipt';

/** The purchase made from this sheet: the catalog, the step and the cart. */
export const useBuyLayer = (onClose: () => void, onSaved?: () => void) => {
  const { player, absorb } = useLevelUp();
  const [catalog, setCatalog] = useState<ICatalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadItemCatalog()
      .then((loaded) => active && setCatalog(loaded))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const [step, setStep] = useState<TBuyStep>('shop');
  const [leaving, setLeaving] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [done, setDone] = useState<IPurchaseDone | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Where the focus was when the way out was asked for. */
  const askedFrom = useRef<Element | null>(null);

  const equipment = player.equipment as
    | { gil?: number; inventory?: unknown }
    | undefined;
  const gil = Number(equipment?.gil) || 0;

  // A purchase sent before may have reached the sheet: tell the forum too.
  const refresh = (data: ISheetRefresh) => {
    absorb(data);
    onSaved?.();
  };

  const purchase = useShopPurchase({
    playerId: String(player._id),
    gil,
    items: catalog?.items ?? [],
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

  /** Units of the plain copy of an item the sheet carries. */
  const have = (itemId: string) =>
    readInventory(equipment?.inventory)
      .filter((l) => l.itemId === itemId && !l.refine && !l.customName)
      .reduce((sum, l) => sum + l.qty, 0);

  const shopOfItem = (categoryId: string, fallback: string) => {
    const category = catalog?.categories.find((c) => c._id === categoryId);
    return category ? shopIdOf(category, catalog?.shops) : fallback;
  };

  const goTo = (next: TBuyStep) => {
    setStep(next);
    setDetailId(null);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const askLeave = () => {
    if (purchase.paying) return;
    const unpaid =
      purchase.rows.length > 0 && step !== 'receipt' && !purchase.blocked;
    if (!unpaid) onClose();
    else if (!leaving) {
      askedFrom.current = document.activeElement;
      setLeaving(true);
    }
  };

  const stay = () => {
    setLeaving(false);
    const from = askedFrom.current as HTMLElement | null;
    requestAnimationFrame(() => {
      if (from?.isConnected && from !== document.body) from.focus();
      else headingRef.current?.focus();
    });
  };

  const back = () => {
    if (purchase.paying) return;
    if (leaving) stay();
    else if (detailId) setDetailId(null);
    else if (step === 'confirm' && !purchase.blocked) {
      purchase.dismiss();
      goTo('shop');
    } else askLeave();
  };

  const pay = async () => {
    const bought = await purchase.pay();
    if (!bought) return;
    setDone(bought);
    goTo('receipt');
  };

  return {
    playerName: player.name ?? '',
    catalog,
    failed,
    gil,
    purchase,
    have,
    shopOfItem,
    step,
    goTo,
    headingRef,
    detailId,
    setDetailId,
    done,
    pay,
    back,
    leave: onClose,
    askLeave,
    leaving,
    stay,
  };
};
