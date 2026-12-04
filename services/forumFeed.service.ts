import type { PortalFeedKey } from '../db/portal/portal';
import { parseForumRss } from '../lib/forumRss';
import {
  PORTAL_FEEDS,
  type IPortalFeedSnapshot,
  type PortalFeedSnapshots,
} from '../lib/portalFeeds';

/**
 * Forum feeds for the portal, fetched on the server with an in-process cache.
 * The URL is never read from content or from a client: origin from
 * FORUM_ORIGIN, path from the PORTAL_FEEDS table. Anonymous request, no
 * cookies, no redirects. Not inside `unstable_cache`: the "last good result"
 * guarantee has to be ours.
 */

const FALLBACK_ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const USER_AGENT = 'if-database portal feed';
const FETCH_TIMEOUT_MS = 5_000;
const MAX_BYTES = 1024 * 1024;
// A visit older than this serves the current list at once and refreshes it in
// the background (stale-while-revalidate), so the next visitor sees the new
// one. The forum builds the RSS on demand, so a short window costs it little:
// single flight keeps it to one request per feed at a time.
const FRESH_MS = 30_000;
// Pause after a failure before trying again.
const RETRY_MS = 60_000;
// How long the last good result may be served when the forum is down.
const STALE_MAX_MS = 24 * 60 * 60_000;

export interface IFeedStoreDeps {
  fetchImpl: typeof fetch;
  now: () => number;
  origin: string;
}

interface IFeedState {
  snapshot: IPortalFeedSnapshot | null;
  goodAt: number;
  failedAt: number | null;
  attemptAt: number;
  inflight: Promise<void> | null;
  logged: boolean;
}

async function readLimited(res: Response, max: number): Promise<string> {
  if (!res.body) throw new Error('Resposta sem corpo');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Resposta grande demais');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export function createFeedStore(deps: IFeedStoreDeps) {
  const states = new Map<PortalFeedKey, IFeedState>();
  const stateOf = (key: PortalFeedKey): IFeedState => {
    let state = states.get(key);
    if (!state) {
      state = {
        snapshot: null,
        goodAt: 0,
        failedAt: null,
        attemptAt: 0,
        inflight: null,
        logged: false,
      };
      states.set(key, state);
    }
    return state;
  };

  async function download(key: PortalFeedKey): Promise<IPortalFeedSnapshot> {
    const origin = new URL(deps.origin);
    if (origin.protocol !== 'https:') throw new Error('Origem não é https');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await deps.fetchImpl(origin.origin + PORTAL_FEEDS[key].path, {
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!(res.headers.get('content-type') ?? '').includes('xml')) {
        throw new Error('Resposta não é XML');
      }
      const length = Number(res.headers.get('content-length'));
      if (Number.isFinite(length) && length > MAX_BYTES) {
        throw new Error('Resposta grande demais');
      }
      const entries = parseForumRss(
        await readLimited(res, MAX_BYTES),
        origin.origin
      );
      // A feed that came but yields nothing is a failure: keep the last good.
      if (entries.length === 0) throw new Error('Feed sem itens válidos');
      return {
        feed: key,
        entries,
        fetchedAt: new Date(deps.now()).toISOString(),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // One fetch per feed at a time (single flight).
  function start(key: PortalFeedKey): Promise<void> {
    const state = stateOf(key);
    if (state.inflight) return state.inflight;
    state.attemptAt = deps.now();
    state.inflight = download(key)
      .then((snapshot) => {
        state.snapshot = snapshot;
        state.goodAt = deps.now();
        state.failedAt = null;
        state.logged = false;
      })
      .catch((error: unknown) => {
        state.failedAt = deps.now();
        if (!state.logged) {
          state.logged = true;
          console.error(
            `Falha ao ler o feed "${key}" do fórum`,
            error instanceof Error ? error.message : error
          );
        }
      })
      .finally(() => {
        state.inflight = null;
      });
    return state.inflight;
  }

  const canRetry = (state: IFeedState) =>
    state.failedAt === null || deps.now() - state.failedAt >= RETRY_MS;

  const usable = (state: IFeedState) =>
    state.snapshot !== null && deps.now() - state.goodAt < STALE_MAX_MS;

  async function getSnapshot(
    key: PortalFeedKey,
    waitMs: number
  ): Promise<IPortalFeedSnapshot | null> {
    const state = stateOf(key);
    const fresh = state.snapshot && deps.now() - state.goodAt < FRESH_MS;
    if (fresh) return state.snapshot;
    const pending = state.inflight ?? (canRetry(state) ? start(key) : null);
    if (usable(state)) return state.snapshot;
    if (!pending) return null;
    // Cold start: wait a little; the fetch goes on for the next request.
    await waitFor(pending, waitMs);
    return usable(state) ? state.snapshot : null;
  }

  async function waitFor(pending: Promise<void>, waitMs: number) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      pending,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, waitMs);
      }),
    ]);
    clearTimeout(timer);
  }

  return {
    /** Snapshots for the given feeds; a feed with nothing to show is null. */
    async getSnapshots(
      keys: PortalFeedKey[],
      { waitMs }: { waitMs: number }
    ): Promise<PortalFeedSnapshots> {
      const entries = await Promise.all(
        keys.map(async (key) => [key, await getSnapshot(key, waitMs)] as const)
      );
      return Object.fromEntries(entries);
    },
    /** Forces a fetch (panel "Atualizar"), at most once a minute per feed. */
    async refresh(
      key: PortalFeedKey,
      waitMs: number
    ): Promise<IPortalFeedSnapshot | null> {
      const state = stateOf(key);
      if (!state.inflight && deps.now() - state.attemptAt >= RETRY_MS) {
        void start(key);
      }
      if (state.inflight) await waitFor(state.inflight, waitMs);
      return usable(state) ? state.snapshot : null;
    },
  };
}

type FeedStore = ReturnType<typeof createFeedStore>;
const globalForFeeds = globalThis as unknown as {
  __portalFeeds?: FeedStore;
};

// Survives HMR in dev.
function defaultStore(): FeedStore {
  return (globalForFeeds.__portalFeeds ??= createFeedStore({
    fetchImpl: (...args) => fetch(...args),
    now: () => Date.now(),
    origin: process.env.FORUM_ORIGIN || FALLBACK_ORIGIN,
  }));
}

export const getFeedSnapshots = (
  keys: PortalFeedKey[],
  options: { waitMs: number }
) => defaultStore().getSnapshots(keys, options);

export const refreshFeed = (key: PortalFeedKey, waitMs: number) =>
  defaultStore().refresh(key, waitMs);
