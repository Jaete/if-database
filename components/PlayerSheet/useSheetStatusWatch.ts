'use client';

import { useEffect, useState } from 'react';

/**
 * The narrator approves or returns a sheet while its owner has the page open:
 * follows the sheet's state and reloads the page when it moves on.
 */

const markerKey = (id: string) => `ifdb-sheet-reload:${id}`;

// A draft's first save turns `blank` into `draft`: not a transition to show.
const normalize = (status: string) => (status === 'blank' ? 'draft' : status);

export const useSheetStatusWatch = ({
  id,
  isOwner,
  status,
  busy,
  saving,
}: {
  id: string;
  isOwner: boolean;
  /** The state the screen shows. */
  status: string | undefined;
  /** A transition of this screen is under way (it reloads on its own). */
  busy: boolean;
  saving: boolean;
}) => {
  const [received, setReceived] = useState('');
  const watching = isOwner && !!status && status !== 'approved';

  useEffect(() => {
    if (!watching || typeof window.EventSource !== 'function') return;
    let source: EventSource | null = null;
    const close = () => {
      source?.close();
      source = null;
    };
    const sync = () => {
      if (document.visibilityState === 'hidden') return close();
      if (source) return;
      source = new EventSource(`/api/embed/players/${id}/events`);
      source.addEventListener('status', (event: MessageEvent<string>) => {
        try {
          const next: unknown = JSON.parse(event.data).status;
          if (typeof next === 'string') setReceived(next);
        } catch {
          // Not ours to read: the next one will do.
        }
      });
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      close();
    };
  }, [id, watching]);

  useEffect(() => {
    if (!watching || !received || busy || saving) return;
    // One reload per state received: a page that comes back stale stays put.
    try {
      const key = markerKey(id);
      if (normalize(received) === normalize(status)) {
        window.sessionStorage.removeItem(key);
        return;
      }
      if (window.sessionStorage.getItem(key) === received) return;
    } catch {
      return;
    }
    // Fields that save on blur get to save first: `saving` then holds this
    // back, and the draft's local backup survives the reload.
    (document.activeElement as HTMLElement | null)?.blur?.();
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(markerKey(id), received);
      } catch {
        return;
      }
      window.location.reload();
    }, 100);
    return () => window.clearTimeout(timer);
  }, [id, watching, received, status, busy, saving]);
};
