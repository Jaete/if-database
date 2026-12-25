'use client';

import { useCallback, useEffect, useState } from 'react';
import { postToHost } from '@/lib/embedHost';
import { parseShopState, type IShopState } from '@/lib/shopBridge';
import { isHostMessage } from './useEmbedIdentity';

const KNOCK_MS = 600;
// The forum scripts may run well after this iframe: keep knocking for a while.
const MAX_KNOCKS = 25;

const CLOSED: IShopState = { canBuy: false, cart: {} };

/**
 * A post's shop talking to the forum page. It identifies nobody: it asks, and
 * the page answers with what the cart drawer knows. No answer (old forum
 * scripts, visitor, page opened directly) leaves the shop as a catalog.
 */
export const useShopBridge = (forumOrigin: string, enabled: boolean) => {
  const [state, setState] = useState<IShopState>(CLOSED);

  useEffect(() => {
    if (!enabled || !forumOrigin || window.parent === window) return;
    let heard = false;
    let knocks = 0;
    let timer = 0;
    const onMessage = (event: MessageEvent) => {
      if (!isHostMessage(event, forumOrigin, window.parent)) return;
      const { type } = event.data;
      if (type !== 'host:shop-hello' && type !== 'host:shop-state') return;
      heard = true;
      window.clearTimeout(timer);
      if (type === 'host:shop-state') setState(parseShopState(event.data));
    };
    const knock = () => {
      if (heard) return;
      postToHost(forumOrigin, { type: 'embed:shop-ready' });
      knocks += 1;
      if (knocks < MAX_KNOCKS) timer = window.setTimeout(knock, KNOCK_MS);
    };
    window.addEventListener('message', onMessage);
    knock();
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [forumOrigin, enabled]);

  const setPacks = useCallback(
    (itemId: string, packs: number) =>
      postToHost(forumOrigin, { type: 'embed:shop-set', itemId, packs }),
    [forumOrigin]
  );

  return { ...state, setPacks };
};
