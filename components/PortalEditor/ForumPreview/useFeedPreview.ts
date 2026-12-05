'use client';

import { useEffect, useState } from 'react';
import type { PortalFeedKey } from '@/db/portal/portal';
import type { IForumOnlineSnapshot } from '@/lib/forumOnline';
import type { IPortalFeedSnapshot, PortalPanelFeed } from '@/lib/portalFeeds';
import { readOnlineBody, refreshNotice } from '../feedSource';

// The server asks the forum at most once a minute per feed.
export const REFRESH_COOLDOWN_S = 60;
const CLOCK_MS = 30_000;

export type FeedStatus = 'loading' | 'ok' | 'empty' | 'error';

/** Last good result of each feed in this tab, so the list does not blink on remount. */
const lastGood = new Map<PortalPanelFeed, unknown>();

interface IFetched<T> {
  snapshot: T | null;
  failed: boolean;
}

/** Turns the JSON body of the endpoint into a snapshot (null: not usable). */
type Reader<T> = (body: unknown) => T | null;

/** The topics feeds: `{ ok, fetchedAt, entries }`. One reader per feed (stable). */
export const readTopicsBody =
  (feed: PortalFeedKey): Reader<IPortalFeedSnapshot> =>
  (data) => {
    const body = (data ?? {}) as {
      ok?: boolean;
      fetchedAt?: string | null;
      entries?: IPortalFeedSnapshot['entries'];
    };
    if (!body.ok || !body.fetchedAt || !Array.isArray(body.entries)) {
      return null;
    }
    return { feed, entries: body.entries, fetchedAt: body.fetchedAt };
  };

const TOPIC_READERS: Record<PortalFeedKey, Reader<IPortalFeedSnapshot>> = {
  recentes: readTopicsBody('recentes'),
  noticias: readTopicsBody('noticias'),
};

async function fetchFeed<T>(
  feed: PortalPanelFeed,
  read: Reader<T>,
  refresh: boolean,
  signal?: AbortSignal
): Promise<IFetched<T>> {
  try {
    const res = await fetch(
      `/api/portal/feeds?feed=${feed}${refresh ? '&refresh=1' : ''}`,
      { signal, cache: 'no-store' }
    );
    if (!res.ok) return { snapshot: null, failed: true };
    const snapshot = read(await res.json());
    return { snapshot, failed: snapshot === null };
  } catch {
    return { snapshot: null, failed: true };
  }
}

interface IState<T> {
  snapshot: T | null;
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

const initial = <T>(feed: PortalPanelFeed): IState<T> => {
  const snapshot = (lastGood.get(feed) as T | undefined) ?? null;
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

interface IOptions<T> {
  feed: PortalPanelFeed;
  read: Reader<T>;
  /** Told after an "Atualizar" that brought a newer reading. */
  onRenewed?: () => void;
  renewedText: string;
}

/**
 * What a forum feed gives right now (GET /api/portal/feeds), for the panel.
 * Read-only: nothing from here is stored in the content.
 */
function useForumRead<T extends { fetchedAt: string }>({
  feed,
  read,
  onRenewed,
  renewedText,
}: IOptions<T>) {
  // The widget is keyed by feed, so `feed` never changes while it is mounted.
  const [state, setState] = useState<IState<T>>(() => initial<T>(feed));

  useEffect(() => {
    const controller = new AbortController();
    fetchFeed(feed, read, false, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.snapshot) lastGood.set(feed, result.snapshot);
      setState((prev) => ({
        ...prev,
        snapshot:
          result.snapshot ?? (lastGood.get(feed) as T | undefined) ?? null,
        failed: result.failed,
        loaded: true,
        now: Date.now(),
      }));
    });
    return () => controller.abort();
  }, [feed, read]);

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
    fetchFeed(feed, read, true).then((result) => {
      if (result.snapshot) lastGood.set(feed, result.snapshot);
      const snapshot =
        result.snapshot ?? (lastGood.get(feed) as T | undefined) ?? null;
      const after = snapshot?.fetchedAt ?? null;
      setState((prev) => ({
        ...prev,
        snapshot,
        failed: result.failed,
        loaded: true,
        refreshing: false,
        now: Date.now(),
        notice: refreshNotice(result.failed, before, after, renewedText),
      }));
      if (!result.failed && after !== before) onRenewed?.();
    });
  };

  return { state, refresh };
}

/** The topics feed behind a list block ("Agora no fórum" of the quests/news). */
export function useFeedPreview(feed: PortalFeedKey) {
  const { state, refresh } = useForumRead<IPortalFeedSnapshot>({
    feed,
    read: TOPIC_READERS[feed],
    renewedText: 'Lista atualizada agora.',
  });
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

/**
 * The online reading behind the "Quem está no fórum" block. `onRenewed` runs
 * when "Atualizar" brought a newer reading (the panel reloads the live preview
 * with it: the preview frame only takes the server's reading when it loads).
 */
export function useOnlinePreview(onRenewed?: () => void) {
  const { state, refresh } = useForumRead<IForumOnlineSnapshot>({
    feed: 'online',
    read: readOnlineBody,
    onRenewed,
    renewedText: 'Leitura atualizada agora.',
  });
  const status: FeedStatus = !state.loaded
    ? 'loading'
    : state.failed
      ? 'error'
      : 'ok';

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
