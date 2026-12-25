'use client';

import { useEffect, useRef, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IEventView } from '@/services/levelUp.service';
import type { IPurchaseReceipt } from '@/services/sheetPurchase.service';
import type { IItemView } from '@/lib/itemCatalog';
import {
  PURCHASE_MAX_LINES,
  PURCHASE_MAX_PACKS,
  type PurchaseCode,
} from '@/lib/sheetPurchase';
import { cartRows, type TCart } from '@/lib/shopCart';
import { cleanCart, shopStore } from '@/lib/shopStorage';

export interface IPurchaseDone {
  purchase: IPurchaseReceipt;
  player: IPublicPlayer;
  history: IEventView[];
  /** The server had already registered this request: nothing was charged now. */
  replayed: boolean;
}

export interface ISheetRefresh {
  player?: IPublicPlayer;
  history?: IEventView[];
}

interface IArgs {
  playerId: string;
  /** The sheet's saved gil. */
  gil: number;
  items: readonly IItemView[];
  onBought: (done: IPurchaseDone) => void;
  /** The server knows a gil, a sheet or a history the screen does not have. */
  onGil: (gil: number) => void;
  onRefresh: (data: ISheetRefresh) => void;
  /** Said when the sheet left the shop, where the caller has a way out. */
  movedNotice?: string;
  /** A payment was refused for lack of a session: identify the buyer again. */
  onSignedOut?: () => void;
  /** Read on mount only; wins over a stored cart. */
  initialCart?: TCart;
  /**
   * Keeps the cart in the tab, by account and sheet. Read on mount only: give
   * the component a `key` when the account or the sheet can change.
   */
  persist?: { forumUserId: number };
}

interface IFailure {
  code: PurchaseCode | 'net';
  message: string;
  /** Names of what left the shop. */
  gone?: string;
}

const gilText = (n: number) => n.toLocaleString('pt-BR');

/**
 * The cart and the payment of a shop purchase, with no tie to the character
 * sheet: the caller says who buys, with how much gil and from which items.
 */
export const useShopPurchase = ({
  playerId,
  gil,
  items,
  onBought,
  onGil,
  onRefresh,
  onSignedOut,
  movedNotice = 'A ficha não está mais na Torre Amarela. Nada foi cobrado.',
  initialCart,
  persist,
}: IArgs) => {
  const accountId = persist?.forumUserId;
  const [cart, setCart] = useState<TCart>(() => {
    if (initialCart) return cleanCart(initialCart);
    return accountId ? shopStore.loadCart(accountId, playerId) : {};
  });
  useEffect(() => {
    if (accountId) shopStore.saveCart(accountId, playerId, cart);
  }, [accountId, playerId, cart]);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [gone, setGone] = useState<string[]>([]);
  const [failure, setFailure] = useState<IFailure | null>(null);
  const [paying, setPaying] = useState(false);
  const busy = useRef(false);

  const rows = cartRows(cart, items, prices);
  const payable = rows.filter((row) => !gone.includes(row.item._id));
  const total = payable.reduce((sum, row) => sum + row.cost, 0);
  const left = gil - total;
  const moved = failure?.code === 'not-in-shop';
  /** This cart cannot be paid any more: the only way is back to the sheet. */
  const blocked = moved || failure?.code === 'request-reused';

  const setPacks = (id: string, packs: number) =>
    setCart((prev) => ({
      ...prev,
      [id]: Math.min(PURCHASE_MAX_PACKS, Math.max(0, Math.floor(packs))),
    }));

  const empty = () => {
    // Now, not in the effect: emptying may be followed by the unmount.
    if (accountId) shopStore.saveCart(accountId, playerId, {});
    setCart({});
    setFailure(null);
  };

  /** Back to browsing: the last refusal has been read. */
  const dismiss = () => setFailure(null);

  const notice = (() => {
    switch (failure?.code) {
      case 'insufficient-gil':
        // Once the cart fits the balance again there is nothing to warn about.
        if (left >= 0) break;
        return `O gil da ficha mudou: agora são ${gilText(gil)}. Faltam ${gilText(-left)} para esta compra. Nada foi cobrado.`;
      case 'price-changed':
        return 'Um preço mudou enquanto você escolhia. Nada foi cobrado: confira o novo total antes de pagar.';
      case 'item-unavailable':
        return `${failure.gone || 'Um item'} saiu da loja. Nada foi cobrado: você pode pagar pelo resto.`;
      case 'not-in-shop':
        return movedNotice;
      case 'sheet-changed':
        return 'A ficha mudou enquanto você comprava. Nada foi cobrado: confira a conta e pague de novo.';
      case 'unauthenticated':
        if (!onSignedOut) return failure.message;
        return 'A sessão tinha expirado. Nada foi cobrado: confira a conta e pague de novo.';
      case 'net':
        return 'O servidor não respondeu. Tente de novo: se a compra já tiver passado, você não paga duas vezes.';
      case undefined:
        break;
      default:
        return failure?.message ?? '';
    }
    if (left < 0) {
      return `Faltam ${gilText(-left)} gil. Tire algum item para pagar.`;
    }
    return payable.length > PURCHASE_MAX_LINES
      ? `No máximo ${PURCHASE_MAX_LINES} itens por compra.`
      : '';
  })();

  const canPay =
    !paying &&
    !blocked &&
    left >= 0 &&
    payable.length > 0 &&
    payable.length <= PURCHASE_MAX_LINES;

  const refused = (
    body: {
      error?: string;
      code?: PurchaseCode;
      gil?: number;
      itemIds?: string[];
      prices?: { itemId: string; price: number }[];
    } & ISheetRefresh
  ) => {
    const code = body.code ?? 'internal';
    let names: string | undefined;
    if (code === 'insufficient-gil' && typeof body.gil === 'number') {
      onGil(body.gil);
    }
    if (code === 'price-changed') {
      setPrices((prev) => ({
        ...prev,
        ...Object.fromEntries(
          (body.prices ?? []).map((p) => [p.itemId, p.price])
        ),
      }));
    }
    if (code === 'item-unavailable') {
      const ids = body.itemIds ?? [];
      setGone((prev) => [...new Set([...prev, ...ids])]);
      names = rows
        .filter((row) => ids.includes(row.item._id))
        .map((row) => row.item.name)
        .join(', ');
    }
    if (code === 'request-reused') shopStore.forgetRequest(playerId);
    if (body.player || body.history) {
      onRefresh({ player: body.player, history: body.history });
    }
    setFailure({ code, message: body.error ?? '', gone: names });
  };

  /** Resolves to the receipt, or null when nothing was confirmed. */
  const pay = async (): Promise<IPurchaseDone | null> => {
    if (busy.current || !canPay) return null;
    busy.current = true;
    setPaying(true);
    setFailure(null);
    // Kept until the server answers, even if this frame is destroyed: the same
    // id is sent again, so the sheet is never charged twice.
    const requestId = shopStore.requestId(playerId, () => crypto.randomUUID());
    try {
      const res = await fetch(`/api/embed/players/${playerId}/purchase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          items: payable.map((row) => ({
            itemId: row.item._id,
            packs: row.packs,
          })),
          expectedTotal: total,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        refused(body);
        // The cart and the request id are kept for the next attempt.
        if (res.status === 401) onSignedOut?.();
        return null;
      }
      const done = body as IPurchaseDone;
      // Now, not in the effect: the frame may go away before it runs.
      if (accountId) shopStore.saveCart(accountId, playerId, {});
      shopStore.forgetRequest(playerId);
      setCart({});
      setPrices({});
      setGone([]);
      onBought(done);
      return done;
    } catch {
      setFailure({ code: 'net', message: '' });
      return null;
    } finally {
      busy.current = false;
      setPaying(false);
    }
  };

  return {
    cart,
    rows,
    payable,
    total,
    left,
    prices,
    gone,
    notice,
    netFailed: failure?.code === 'net',
    moved,
    blocked,
    paying,
    canPay,
    setPacks,
    empty,
    dismiss,
    pay,
  };
};

export type TShopPurchase = ReturnType<typeof useShopPurchase>;
