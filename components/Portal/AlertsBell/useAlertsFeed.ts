'use client';

import { useEffect, useState } from 'react';

import { cleanAlerts, type IBellAlert } from '@/lib/portalAlerts';

const LIVE_KEY = 'ifdb_avisos_live';
const LIVE_TTL = 30 * 60 * 1000;
const RETRY_MS = 15_000;
const RETRY_MAX_MS = 5 * 60 * 1000;

export interface IAlertsFeed {
  // In an active adventure.
  live: boolean;
  alerts: IBellAlert[];
}

interface ILiveCache {
  uid: number;
  live: boolean;
  at: number;
}

const isHidden = () => document.visibilityState === 'hidden';

const readCache = (userId: number): ILiveCache | null => {
  try {
    const cache = JSON.parse(localStorage.getItem(LIVE_KEY) ?? 'null');
    return cache?.uid === userId ? cache : null;
  } catch {
    return null;
  }
};

const writeCache = (cache: ILiveCache) => {
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked.
  }
};

/**
 * The user's alerts, kept fresh like the forum's script does: not in an active
 * adventure, one read cached for 30 min; in one, a single EventSource that says
 * when to read again, closed while the tab is hidden, reopened with backoff.
 * Null until the first answer (no bell yet).
 */
export function useAlertsFeed(userId: number): IAlertsFeed | null {
  const [feed, setFeed] = useState<IAlertsFeed | null>(null);

  useEffect(() => {
    const url = `/api/embed/adventures/user/${userId}/alerts`;
    let disposed = false;
    let live = false;
    let source: EventSource | null = null;
    let fails = 0;
    let inflight = false;
    let again = false;
    let readyCount = 0;
    let reopenTimer: number | undefined;
    let recheckTimer: number | undefined;

    const closeSource = () => {
      window.clearTimeout(reopenTimer);
      source?.close();
      source = null;
    };

    const openSource = () => {
      if (disposed || source || !live || isHidden()) return;
      if (typeof window.EventSource !== 'function') return;
      const next = new EventSource(`${url}/events`);
      source = next;
      next.addEventListener('ready', () => {
        if (source !== next) return;
        fails = 0;
        // The first `ready` follows the read that just happened; later ones
        // cover a gap.
        if (readyCount++) refresh();
      });
      next.addEventListener('changed', () => {
        if (source === next) refresh();
      });
      next.onerror = () => {
        if (source !== next) return;
        closeSource();
        fails += 1;
        reopenTimer = window.setTimeout(
          openSource,
          Math.min(RETRY_MS * 2 ** (fails - 1), RETRY_MAX_MS)
        );
      };
    };

    const scheduleRecheck = () => {
      window.clearTimeout(recheckTimer);
      recheckTimer = window.setTimeout(() => {
        // Hidden: done again when the tab comes back.
        if (!isHidden()) refresh();
      }, LIVE_TTL);
    };

    const apply = (data: unknown) => {
      live = Boolean((data as { live?: unknown } | null)?.live);
      writeCache({ uid: userId, live, at: Date.now() });
      setFeed({ live, alerts: live ? cleanAlerts(data) : [] });
      if (live) {
        openSource();
      } else {
        closeSource();
        scheduleRecheck();
      }
    };

    const refresh = () => {
      if (inflight) {
        again = true;
        return;
      }
      inflight = true;
      fetch(url, { headers: { Accept: 'application/json' } })
        .then((res) => {
          if (!res.ok) throw new Error('status');
          return res.json();
        })
        .then((data: unknown) => {
          inflight = false;
          if (disposed) return;
          apply(data);
          if (again) {
            again = false;
            refresh();
          }
        })
        .catch(() => {
          inflight = false;
          again = false;
        });
    };

    const onVisible = () => {
      if (isHidden()) {
        closeSource();
        return;
      }
      const cache = readCache(userId);
      if (live || !cache || Date.now() - cache.at >= LIVE_TTL) refresh();
      openSource();
    };

    // Deferred so that a mount undone at once makes no request.
    const startTimer = window.setTimeout(() => {
      const cache = readCache(userId);
      if (cache && !cache.live && Date.now() - cache.at < LIVE_TTL) {
        setFeed({ live: false, alerts: [] });
        scheduleRecheck();
        return;
      }
      refresh();
    }, 0);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      disposed = true;
      closeSource();
      window.clearTimeout(startTimer);
      window.clearTimeout(recheckTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  return feed;
}
