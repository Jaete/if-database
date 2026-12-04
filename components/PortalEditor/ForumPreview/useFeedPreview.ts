'use client';

import { useEffect, useState } from 'react';
import type { PortalFeedKey } from '@/db/portal/portal';
import type { IPortalFeedSnapshot } from '@/lib/portalFeeds';

// The server asks the forum at most once a minute per feed.
export const REFRESH_COOLDOWN_S = 60;
const CLOCK_MS = 30_000;

export type FeedStatus = 'loading' | 'ok' | 'empty' | 'error';

/** Last good result of each feed in this tab, so the list does not blink on remount. */
const lastGood = new Map<PortalFeedKey, IPortalFeedSnapshot>();

interface IFetched {
  snapshot: IPortalFeedSnapshot | null;
  failed: boolean;
}

async function fetchFeed(
  feed: PortalFeedKey,
  refresh: boolean,
  signal?: AbortSignal
): Promise<IFetched> {
  try {
    const res = await fetch(
      `/api/portal/feeds?feed=${feed}${refresh ? '&refresh=1' : ''}`,
      { signal, cache: 'no-store' }
    );
    if (!res.ok) return { snapshot: null, failed: true };
    const data: unknown = await res.json();
    const body = data as {
      ok?: boolean;
      fetchedAt?: string | null;
      entries?: IPortalFeedSnapshot['entries'];
    };
    if (!body.ok || !body.fetchedAt || !Array.isArray(body.entries)) {
      return { snapshot: null, failed: true };
    }
    return {
      snapshot: { feed, entries: body.entries, fetchedAt: body.fetchedAt },
      failed: false,
    };
  } catch {
    return { snapshot: null, failed: true };
  }
}

interface IState {
  snapshot: IPortalFeedSnapshot | null;
  /** The last request failed (the snapshot, if any, is the last good one). */
  failed: boolean;
  loaded: boolean;
  refreshing: boolean;
  /** Seconds left before "Atualizar" works again. */
  cooldown: number;
  /** What the last "Atualizar" did, for the live region. */
  notice: string | null;
  now: number;
}

const initial = (feed: PortalFeedKey): IState => {
  const snapshot = lastGood.get(feed) ?? null;
  return {
    snapshot,
    failed: false,
    loaded: snapshot !== null,
    refreshing: false,
    cooldown: 0,
    notice: null,
    now: Date.now(),
  };
};

/**
 * What the forum feed gives right now (GET /api/portal/feeds), for the panel.
 * Read-only: nothing from here is stored in the content.
 */
export function useFeedPreview(feed: PortalFeedKey) {
  // The widget is keyed by feed, so `feed` never changes while it is mounted.
  const [state, setState] = useState<IState>(() => initial(feed));

  useEffect(() => {
    const controller = new AbortController();
    fetchFeed(feed, false, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.snapshot) lastGood.set(feed, result.snapshot);
      setState((prev) => ({
        ...prev,
        snapshot: result.snapshot ?? lastGood.get(feed) ?? null,
        failed: result.failed,
        loaded: true,
        now: Date.now(),
      }));
    });
    return () => controller.abort();
  }, [feed]);

  // The relative times and the cooldown tick.
  const ticking = state.cooldown > 0;
  useEffect(() => {
    const timer = setInterval(
      () =>
        setState((prev) => ({
          ...prev,
          now: Date.now(),
          cooldown: Math.max(0, prev.cooldown - (ticking ? 1 : 0)),
        })),
      ticking ? 1000 : CLOCK_MS
    );
    return () => clearInterval(timer);
  }, [ticking]);

  const refresh = () => {
    if (state.refreshing || state.cooldown > 0) return;
    const before = state.snapshot?.fetchedAt ?? null;
    setState({
      ...state,
      refreshing: true,
      cooldown: REFRESH_COOLDOWN_S,
      notice: null,
    });
    fetchFeed(feed, true).then((result) => {
      if (result.snapshot) lastGood.set(feed, result.snapshot);
      const snapshot = result.snapshot ?? lastGood.get(feed) ?? null;
      setState((prev) => ({
        ...prev,
        snapshot,
        failed: result.failed,
        loaded: true,
        refreshing: false,
        now: Date.now(),
        notice: result.failed
          ? 'O fórum não respondeu.'
          : snapshot?.fetchedAt === before
            ? 'O fórum foi consultado há pouco; o app pede de novo no máximo uma vez por minuto.'
            : 'Lista atualizada agora.',
      }));
    });
  };

  const status: FeedStatus = !state.loaded
    ? 'loading'
    : state.failed
      ? 'error'
      : state.snapshot && state.snapshot.entries.length > 0
        ? 'ok'
        : 'empty';

  return {
    status,
    snapshot: state.snapshot,
    refreshing: state.refreshing,
    cooldown: state.cooldown,
    notice: state.notice,
    now: state.now,
    refresh,
  };
}
