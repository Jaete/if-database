'use client';

import { useCallback, useEffect, useState } from 'react';

export const EMBED_MSG_SOURCE = 'ifdb-embed';
const KNOCK_INTERVAL_MS = 400;
const MAX_KNOCKS = 5;
// After the last knock, wait this long for any answer before giving up.
const GIVE_UP_MS = 1500;
// Once the forum answered `host:hello`, the rest of the handshake (cookie reuse
// or the nonce verification) must finish within this time, or the UI gets a
// final "could not identify you" state instead of waiting forever.
const VERIFY_TIMEOUT_MS = 8000;

export interface IEmbedIdentity {
  forumUserId: number;
  username: string;
}

// 'failed': the forum answered but the identification never completed.
export type EmbedIdentityState = 'unknown' | 'none' | 'identified' | 'failed';

/**
 * Whether a message event comes from the forum page hosting this iframe and
 * speaks our protocol. Pure, so it can be tested without a browser.
 */
export function isHostMessage(
  event: { origin: string; source: unknown; data: unknown },
  forumOrigin: string,
  parent: unknown
): event is { origin: string; source: unknown; data: Record<string, unknown> } {
  if (event.origin !== forumOrigin) return false;
  if (event.source !== parent) return false;
  const data = event.data as { source?: unknown } | null;
  return !!data && typeof data === 'object' && data.source === EMBED_MSG_SOURCE;
}

/** Parses the `forumUserId` of a `host:hello` payload; null if logged out. */
export function parseHelloUserId(data: Record<string, unknown>): number | null {
  const user = data.user as { forumUserId?: unknown } | null | undefined;
  if (!user) return null;
  const id = Number(user.forumUserId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// No parent window (page opened directly) or no forum origin: nothing to ask.
function hasHost(forumOrigin?: string) {
  return (
    !!forumOrigin && typeof window !== 'undefined' && window.parent !== window
  );
}

/**
 * Handshake with the forum's sso.js (the same one the player sheet embed uses):
 *  1. iframe -> parent `embed:ready` (repeated, since sso.js may not be
 *     listening yet); parent answers `host:hello` with the logged-in user.
 *  2. iframe GET /api/auth/forum/embed-session?expect=<id>: a cookie of that
 *     very account is reused.
 *  3. Otherwise iframe -> parent `embed:verify-request`; sso.js writes a nonce
 *     in the forum profile and answers `host:verify-result` with a ticket,
 *     which the iframe POSTs to /api/auth/forum/embed-session (sets cookie).
 * No parent, no forumOrigin, no logged user or any failure -> 'none'. A host
 * that answered `host:hello` but never completed the verification -> 'failed'
 * after VERIFY_TIMEOUT_MS (`refresh()` starts over).
 */
export function useEmbedIdentity({ forumOrigin }: { forumOrigin?: string }) {
  const [state, setState] = useState<EmbedIdentityState>(() =>
    hasHost(forumOrigin) ? 'unknown' : 'none'
  );
  const [identity, setIdentity] = useState<IEmbedIdentity | null>(null);
  const [round, setRound] = useState(0);

  const refresh = useCallback(() => {
    if (!hasHost(forumOrigin)) return;
    setState('unknown');
    setIdentity(null);
    setRound((n) => n + 1);
  }, [forumOrigin]);

  useEffect(() => {
    if (!forumOrigin || !hasHost(forumOrigin)) return;

    let alive = true;
    let knocks = 0;
    let asked = false;
    let gotHello = false;
    let requestId = '';
    let timer = 0;
    let verifyTimer = 0;

    const fail = () => {
      if (!alive) return;
      window.clearTimeout(verifyTimer);
      setIdentity(null);
      setState('none');
    };

    const knock = () => {
      if (!alive || gotHello) return;
      window.parent.postMessage(
        { source: EMBED_MSG_SOURCE, type: 'embed:ready' },
        '*'
      );
      knocks += 1;
      timer = window.setTimeout(
        knocks < MAX_KNOCKS ? knock : fail,
        knocks < MAX_KNOCKS ? KNOCK_INTERVAL_MS : GIVE_UP_MS
      );
    };

    const done = (forumUserId: number, username: string) => {
      if (!alive) return;
      window.clearTimeout(verifyTimer);
      setIdentity({ forumUserId, username });
      setState('identified');
    };

    const endSession = async () => {
      try {
        await fetch('/api/auth/forum/embed-session', { method: 'DELETE' });
      } catch {
        // Offline: still anonymous.
      }
      fail();
    };

    const exchangeTicket = async (ticket: unknown, forumUserId: number) => {
      try {
        const res = await fetch('/api/auth/forum/embed-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket }),
        });
        if (!res.ok) return fail();
        const body = await res.json();
        done(forumUserId, String(body.username ?? ''));
      } catch {
        fail();
      }
    };

    const reuseOrVerify = async (forumUserId: number, origin: string) => {
      try {
        const res = await fetch(
          `/api/auth/forum/embed-session?expect=${forumUserId}`
        );
        if (!alive) return;
        if (res.ok) {
          const body = await res.json();
          if (Number(body.forumUserId) === forumUserId) {
            done(forumUserId, String(body.username ?? ''));
            return;
          }
        }
      } catch {
        // Fall through to the nonce handshake.
      }
      if (!alive) return;
      requestId = crypto.randomUUID();
      window.parent.postMessage(
        { source: EMBED_MSG_SOURCE, type: 'embed:verify-request', requestId },
        origin
      );
    };

    let helloUserId = 0;
    const onMessage = (event: MessageEvent) => {
      if (!isHostMessage(event, forumOrigin, window.parent)) return;
      const data = event.data;

      if (data.type === 'host:hello') {
        gotHello = true;
        window.clearTimeout(timer);
        if (asked) return;
        asked = true;
        verifyTimer = window.setTimeout(() => {
          if (!alive) return;
          setIdentity(null);
          setState('failed');
        }, VERIFY_TIMEOUT_MS);
        const id = parseHelloUserId(data);
        if (id === null) {
          void endSession();
          return;
        }
        helloUserId = id;
        void reuseOrVerify(id, event.origin);
        return;
      }

      if (data.type === 'host:verify-result') {
        if (data.requestId !== requestId || !helloUserId) return;
        if (!data.ok) return fail();
        void exchangeTicket(data.ticket, helloUserId);
      }
    };

    window.addEventListener('message', onMessage);
    knock();

    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearTimeout(verifyTimer);
      window.removeEventListener('message', onMessage);
    };
  }, [forumOrigin, round]);

  return { state, identity, refresh };
}
