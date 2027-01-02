/**
 * In-process stale-while-revalidate cache. A stored value is returned at once;
 * once older than `freshMs` it is also reloaded in the background, so writes
 * from another process (the import scripts) show up without a deploy.
 */
interface IStore {
  entries: Map<string, { value: unknown; at: number }>;
  loading: Map<string, Promise<unknown>>;
}

declare global {
  var swrStore: IStore | undefined;
}

// On `globalThis`: pages and route handlers may get their own module copies.
const store = (globalThis.swrStore ??= {
  entries: new Map(),
  loading: new Map(),
});

export function swr<T>(
  key: string,
  freshMs: number,
  load: () => Promise<T>,
  now: () => number = Date.now
): Promise<T> {
  const refresh = () => {
    let pending = store.loading.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = load()
        .then((value) => {
          // "Not found" is not kept: a new record must show up right away.
          if (value === null || value === undefined) store.entries.delete(key);
          else store.entries.set(key, { value, at: now() });
          return value;
        })
        .finally(() => store.loading.delete(key));
      store.loading.set(key, pending);
    }
    return pending;
  };

  const entry = store.entries.get(key);
  if (!entry) return refresh();
  if (now() - entry.at >= freshMs) {
    refresh().catch((error) =>
      console.error(`Cache ${key}: a atualização falhou`, error)
    );
  }
  return Promise.resolve(entry.value as T);
}
