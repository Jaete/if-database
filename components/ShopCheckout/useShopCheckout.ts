'use client';

import { useEffect, useRef, useState } from 'react';
import type { ICatalog } from '@/lib/itemCatalog';
import type { TCart } from '@/lib/shopCart';
import {
  useShopPurchase,
  type IPurchaseDone,
  type ISheetRefresh,
} from '@/hooks/useShopPurchase';
import { loadItemCatalog } from '../PlayerSheet/catalogs';

export type TBuyStep = 'shop' | 'confirm' | 'receipt';

export interface ICheckoutSheet {
  id: string;
  name: string;
  /** Saved gil and inventory of the sheet. */
  gil: number;
  inventory: unknown;
}

/** What names the way out: it depends on where the shop was opened. */
export interface ICheckoutTexts {
  /** Button that goes back where the buyer came from. */
  leave: string;
  /** Button that drops the cart and leaves. */
  drop: string;
  loadFailed: string;
  /** The sheet left the shop in the middle of the purchase. */
  moved: string;
}

interface IArgs {
  sheet: ICheckoutSheet;
  texts: ICheckoutTexts;
  onClose: () => void;
  onBought: (done: IPurchaseDone) => void;
  onGil: (gil: number) => void;
  onRefresh: (data: ISheetRefresh) => void;
  onSignedOut?: () => void;
  initialCart?: TCart;
  persist?: { forumUserId: number };
}

/** A shop purchase of one sheet: the catalog, the step and the cart. */
export const useShopCheckout = ({
  sheet,
  texts,
  onClose,
  onBought,
  onGil,
  onRefresh,
  onSignedOut,
  initialCart,
  persist,
}: IArgs) => {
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

  const purchase = useShopPurchase({
    playerId: sheet.id,
    gil: sheet.gil,
    items: catalog?.items ?? [],
    onBought,
    onGil,
    onRefresh,
    onSignedOut,
    movedNotice: texts.moved,
    initialCart,
    persist,
  });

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

  const drop = () => {
    purchase.empty();
    onClose();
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
    sheet,
    texts,
    catalog,
    failed,
    purchase,
    step,
    goTo,
    headingRef,
    detailId,
    setDetailId,
    done,
    pay,
    back,
    leave: onClose,
    drop,
    askLeave,
    leaving,
    stay,
  };
};

export type TShopCheckout = ReturnType<typeof useShopCheckout>;
