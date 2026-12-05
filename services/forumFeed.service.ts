import type { PortalFeedKey } from '../db/portal/portal';
import { parseForumRss } from '../lib/forumRss';
import {
  createSnapshotStore,
  FETCH_TIMEOUT_MS,
  MAX_BYTES,
  readLimited,
} from '../lib/serverSnapshotStore';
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

export function createFeedStore(deps: IFeedStoreDeps) {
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

  const store = createSnapshotStore<PortalFeedKey, IPortalFeedSnapshot>({
    now: deps.now,
    load: download,
    freshMs: FRESH_MS,
    retryMs: RETRY_MS,
    staleMaxMs: STALE_MAX_MS,
    describe: (key) => `Falha ao ler o feed "${key}" do fórum`,
  });

  return {
    /** Snapshots for the given feeds; a feed with nothing to show is null. */
    async getSnapshots(
      keys: PortalFeedKey[],
      { waitMs }: { waitMs: number }
    ): Promise<PortalFeedSnapshots> {
      const entries = await Promise.all(
        keys.map(async (key) => [key, await store.get(key, waitMs)] as const)
      );
      return Object.fromEntries(entries);
    },
    /** Forces a fetch (panel "Atualizar"), at most once a minute per feed. */
    refresh: (key: PortalFeedKey, waitMs: number) => store.refresh(key, waitMs),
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
