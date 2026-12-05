import {
  parseForumOnline,
  type IForumOnlineSnapshot,
} from '../lib/forumOnline';
import {
  createSnapshotStore,
  FETCH_TIMEOUT_MS,
  MAX_BYTES,
  readLimited,
} from '../lib/serverSnapshotStore';

/**
 * "Who is online" for the portal, read from the forum home page on the server
 * with an in-process cache. Origin from FORUM_ORIGIN, fixed path, anonymous
 * request (no cookies). Redirects are followed by hand, at most 3 hops, and
 * only to the same origin as FORUM_ORIGIN (the forum moves /forum to /). One
 * timeout covers every hop and the body. Failures log only the error message,
 * never anything from the page (it names users).
 */

const FALLBACK_ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const PATH = '/forum';
const USER_AGENT = 'if-database portal online';
const FRESH_MS = 60_000;
const RETRY_MS = 60_000;
const STALE_MAX_MS = 30 * 60_000;
const KEY = 'online';
const MAX_HOPS = 3;

export interface IOnlineStoreDeps {
  fetchImpl: typeof fetch;
  now: () => number;
  origin: string;
}

export function createOnlineStore(deps: IOnlineStoreDeps) {
  async function download(): Promise<IForumOnlineSnapshot> {
    const origin = new URL(deps.origin);
    if (origin.protocol !== 'https:') throw new Error('Origem não é https');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      let url = origin.origin + PATH;
      let hops = 0;
      let res: Response;
      for (;;) {
        res = await deps.fetchImpl(url, {
          redirect: 'manual',
          credentials: 'omit',
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
        });
        if (res.status < 300 || res.status > 399) break;
        await res.body?.cancel().catch(() => undefined);
        if (hops >= MAX_HOPS) throw new Error('Redirecionamentos demais');
        hops += 1;
        const location = res.headers.get('location');
        if (!location) throw new Error('Redirecionamento sem destino');
        const next = new URL(location, url);
        if (next.origin !== origin.origin) {
          throw new Error('Redirecionamento para outra origem');
        }
        url = next.href;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!(res.headers.get('content-type') ?? '').includes('html')) {
        throw new Error('Resposta não é HTML');
      }
      const length = Number(res.headers.get('content-length'));
      if (Number.isFinite(length) && length > MAX_BYTES) {
        throw new Error('Resposta grande demais');
      }
      const snapshot = parseForumOnline(
        await readLimited(res, MAX_BYTES),
        new Date(deps.now()).toISOString()
      );
      // A page without the counts is a failure: keep the last good.
      if (!snapshot) throw new Error('Página sem dados de usuários online');
      return snapshot;
    } finally {
      clearTimeout(timer);
    }
  }

  const store = createSnapshotStore<typeof KEY, IForumOnlineSnapshot>({
    now: deps.now,
    load: download,
    freshMs: FRESH_MS,
    retryMs: RETRY_MS,
    staleMaxMs: STALE_MAX_MS,
    describe: () => 'Falha ao ler os usuários online do fórum',
  });

  return {
    /** The online snapshot, or null when there is nothing usable. */
    getSnapshot: (waitMs: number) => store.get(KEY, waitMs),
    /** Forces a read, at most once a minute (the panel's "Atualizar"). */
    refresh: (waitMs: number) => store.refresh(KEY, waitMs),
  };
}

type OnlineStore = ReturnType<typeof createOnlineStore>;
const globalForOnline = globalThis as unknown as {
  __portalOnline?: OnlineStore;
};

// Survives HMR in dev.
function defaultStore(): OnlineStore {
  return (globalForOnline.__portalOnline ??= createOnlineStore({
    fetchImpl: (...args) => fetch(...args),
    now: () => Date.now(),
    origin: process.env.FORUM_ORIGIN || FALLBACK_ORIGIN,
  }));
}

export const getForumOnline = (waitMs: number) =>
  defaultStore().getSnapshot(waitMs);

export const refreshForumOnline = (waitMs: number) =>
  defaultStore().refresh(waitMs);
