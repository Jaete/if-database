'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import {
  PORTAL_MESSAGE_SOURCE,
  parseForumState,
  type ForumViewer,
  type IForumState,
  type PortalMessage,
} from '@/lib/forumSession';
import { applyAlertOp, type AlertOp } from '@/lib/portalAlerts';

// Without an answer from the forum by then, the visitor counts as logged out.
const ANSWER_TIMEOUT_MS = 3000;

const noSubscribe = () => () => {};
const inFrame = () => window.parent !== window;
// The server can't know: it renders as if in the forum, still waiting.
const inFrameOnServer = () => true;

/**
 * Talks to the forum page around the portal iframe (portal-wrapper.html).
 * Opened outside the forum (direct access, editor preview) it is logged out
 * and the simple mode lives only in this page.
 */
export function useForumSession(forumOrigin: string) {
  const framed = useSyncExternalStore(noSubscribe, inFrame, inFrameOnServer);
  const bridged = Boolean(forumOrigin) && framed;
  const [state, setState] = useState<IForumState | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [simpleChoice, setSimpleChoice] = useState<boolean | null>(null);

  const post = (message: PortalMessage) => {
    if (!bridged) return;
    window.parent.postMessage(
      { source: PORTAL_MESSAGE_SOURCE, ...message },
      forumOrigin
    );
  };

  useEffect(() => {
    if (!bridged) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== forumOrigin || event.source !== window.parent) {
        return;
      }
      const next = parseForumState(event.data);
      if (next) setState(next);
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage(
      { source: PORTAL_MESSAGE_SOURCE, type: 'hello' },
      forumOrigin
    );
    const timer = window.setTimeout(() => setTimedOut(true), ANSWER_TIMEOUT_MS);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
    };
  }, [bridged, forumOrigin]);

  const viewer: ForumViewer | null =
    state?.viewer ?? (!bridged || timedOut ? { loggedIn: false } : null);
  const simple = simpleChoice ?? state?.simple ?? false;

  return {
    viewer,
    simple,
    // Whether "Sair" can go through the forum page (it knows the session key).
    bridged,
    setSimple: (on: boolean) => {
      setSimpleChoice(on);
      post({ type: 'simple', on });
    },
    // The forum user id and the alert marks, when the bell can be shown.
    alerts: state?.alerts,
    // Applied here at once and saved on the forum.
    updateAlerts: (op: AlertOp, ids: string[]) => {
      setState((prev) =>
        prev?.alerts
          ? {
              ...prev,
              alerts: {
                ...prev.alerts,
                ...applyAlertOp(prev.alerts, op, ids),
              },
            }
          : prev
      );
      post({ type: 'alerts', op, ids });
    },
    logout: () => post({ type: 'logout' }),
    openAdmin: () => post({ type: 'admin' }),
    go: (path: string) => post({ type: 'go', path }),
  };
}
