/** Least recently used cache bounded by the bytes it holds. */
export function createByteCache<T>(
  maxBytes: number,
  sizeOf: (value: T) => number
) {
  const entries = new Map<string, T>();
  let total = 0;

  const remove = (key: string) => {
    const value = entries.get(key);
    if (value === undefined) return;
    total -= sizeOf(value);
    entries.delete(key);
  };

  return {
    get(key: string) {
      const value = entries.get(key);
      if (value !== undefined) {
        // Re-inserted: the map's order is the eviction order.
        entries.delete(key);
        entries.set(key, value);
      }
      return value;
    },
    set(key: string, value: T) {
      remove(key);
      if (sizeOf(value) > maxBytes) return;
      entries.set(key, value);
      total += sizeOf(value);
      for (const oldest of entries.keys()) {
        if (total <= maxBytes) break;
        remove(oldest);
      }
    },
    deletePrefix(prefix: string) {
      for (const key of [...entries.keys()]) {
        if (key.startsWith(prefix)) remove(key);
      }
    },
  };
}
