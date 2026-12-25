'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';
import type { IShopBuyer } from '@/lib/shopBuyer';

// Another embed of the page may have written its nonce over ours.
const RETRY_MS = 5000;

export interface IShopper {
  forumUserId: number;
  buyer: IShopBuyer;
  /** Grows on every server answer, so a repeated answer is still news. */
  read: number;
}

const noSubscribe = () => () => {};

/** Who buys in the forum shop: identified once, read again on demand. */
export const useShopBuyer = (forumOrigin: string) => {
  const { state, identity, refresh } = useEmbedIdentity({ forumOrigin });
  const [shopper, setShopper] = useState<IShopper | null>(null);
  const forumUserId = identity?.forumUserId;
  // The server render knows no host: it must not claim the session is lost.
  const isClient = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  );
  const signedOut = isClient && (state === 'none' || state === 'failed');
  // The last read of the sheet failed: with nothing to show, that is final.
  const [unread, setUnread] = useState(false);
  // What was read before is void, and must not come back while retrying.
  if (signedOut && shopper) setShopper(null);

  // One automatic retry for each time the identification is lost.
  const retried = useRef(false);
  useEffect(() => {
    if (state === 'identified') retried.current = false;
    if (retried.current || (state !== 'none' && state !== 'failed')) return;
    const timer = window.setTimeout(() => {
      retried.current = true;
      refresh();
    }, RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [state, refresh]);

  /** Grows on each new identification: older answers are dropped. */
  const round = useRef(0);
  /** Identified again since the last good read: once is enough. */
  const redone = useRef(false);

  const reload = useCallback(async () => {
    if (!forumUserId) return;
    const asked = round.current;
    try {
      const res = await fetch(`/api/embed/shop/buyer?expect=${forumUserId}`, {
        cache: 'no-store',
      });
      if (asked !== round.current) return;
      // The session ended or is another account's: identify again.
      if (res.status === 401 || res.status === 409) {
        if (redone.current) {
          setShopper(null);
          setUnread(true);
          return;
        }
        redone.current = true;
        round.current += 1;
        return refresh();
      }
      if (!res.ok) return setUnread(true);
      const buyer = (await res.json()) as IShopBuyer;
      redone.current = false;
      setUnread(false);
      setShopper((prev) => ({
        forumUserId,
        buyer,
        read: (prev?.read ?? 0) + 1,
      }));
    } catch {
      // Offline: what was read stays; the server decides at payment anyway.
      setUnread(true);
    }
  }, [forumUserId, refresh]);

  /** Asked from outside: whatever is missing is tried again. */
  const recheck = useCallback(() => {
    redone.current = false;
    if (signedOut) refresh();
    else void reload();
  }, [signedOut, refresh, reload]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, [reload]);

  const setGil = useCallback(
    (gil: number) =>
      setShopper((prev) => prev && { ...prev, buyer: { ...prev.buyer, gil } }),
    []
  );

  // While identifying again the last read stays, so the cart keeps its step.
  const current =
    shopper && (!forumUserId || shopper.forumUserId === forumUserId)
      ? shopper
      : null;

  return {
    shopper: current,
    /** Nobody can be identified, or the sheet cannot be read. */
    lost: signedOut || (unread && !current),
    recheck,
    reload,
    setGil,
  };
};
