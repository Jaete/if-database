// Generic in-process snapshot cache for data fetched from the forum on the
// server: single flight, stale-while-revalidate, retry pause after a failure
// and a maximum age for the last good result. Network and parsing live in the
// injected `load`; time is injected so tests need no real clock.

export const FETCH_TIMEOUT_MS = 5_000;
export const MAX_BYTES = 1024 * 1024;

/** Reads a body as text, failing as soon as it passes `max` bytes. */
export async function readLimited(res: Response, max: number): Promise<string> {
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

export interface ISnapshotStoreOptions<K, T> {
  now: () => number;
  /** Downloads and parses; throws on any failure (the last good is kept). */
  load: (key: K) => Promise<T>;
  /** Younger than this is served as is. */
  freshMs: number;
  /** Pause after a failure (and between forced refreshes). */
  retryMs: number;
  /** How long the last good result may be served. */
  staleMaxMs: number;
  /** Logged on the first failure of a streak; must not carry user data. */
  describe: (key: K) => string;
}

interface IState<T> {
  snapshot: T | null;
  goodAt: number;
  failedAt: number | null;
  attemptAt: number;
  inflight: Promise<void> | null;
  logged: boolean;
}

export function createSnapshotStore<K, T>(opts: ISnapshotStoreOptions<K, T>) {
  const { now, load, freshMs, retryMs, staleMaxMs, describe } = opts;
  const states = new Map<K, IState<T>>();
  const stateOf = (key: K): IState<T> => {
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

  // One fetch per key at a time (single flight).
  function start(key: K): Promise<void> {
    const state = stateOf(key);
    if (state.inflight) return state.inflight;
    state.attemptAt = now();
    state.inflight = load(key)
      .then((snapshot) => {
        state.snapshot = snapshot;
        state.goodAt = now();
        state.failedAt = null;
        state.logged = false;
      })
      .catch((error: unknown) => {
        state.failedAt = now();
        if (!state.logged) {
          state.logged = true;
          console.error(
            describe(key),
            error instanceof Error ? error.message : error
          );
        }
      })
      .finally(() => {
        state.inflight = null;
      });
    return state.inflight;
  }

  const canRetry = (state: IState<T>) =>
    state.failedAt === null || now() - state.failedAt >= retryMs;

  const usable = (state: IState<T>) =>
    state.snapshot !== null && now() - state.goodAt < staleMaxMs;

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
    /** The snapshot for `key`, or null when there is nothing usable. */
    async get(key: K, waitMs: number): Promise<T | null> {
      const state = stateOf(key);
      const fresh = state.snapshot && now() - state.goodAt < freshMs;
      if (fresh) return state.snapshot;
      const pending = state.inflight ?? (canRetry(state) ? start(key) : null);
      if (usable(state)) return state.snapshot;
      if (!pending) return null;
      // Cold start: wait a little; the fetch goes on for the next request.
      await waitFor(pending, waitMs);
      return usable(state) ? state.snapshot : null;
    },
    /** Forces a fetch, at most once per `retryMs` per key. */
    async refresh(key: K, waitMs: number): Promise<T | null> {
      const state = stateOf(key);
      if (!state.inflight && now() - state.attemptAt >= retryMs) {
        void start(key);
      }
      if (state.inflight) await waitFor(state.inflight, waitMs);
      return usable(state) ? state.snapshot : null;
    },
  };
}
