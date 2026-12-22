// Tiny in-memory fixed-window limiter (per process), keyed by string.

export interface IFixedWindowLimiter {
  /** True when the hit is allowed. */
  hit(key: string): boolean;
}

export function createFixedWindowLimiter(
  limit: number,
  windowMs: number,
  now: () => number = Date.now,
  maxKeys = 5000
): IFixedWindowLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    hit(key) {
      const t = now();
      if (windows.size >= maxKeys) {
        for (const [k, w] of windows) {
          if (t - w.start >= windowMs) windows.delete(k);
        }
        // Still full of live windows: drop the oldest rather than grow.
        if (windows.size >= maxKeys) {
          const oldest = windows.keys().next().value;
          if (oldest !== undefined) windows.delete(oldest);
        }
      }
      const w = windows.get(key);
      if (!w || t - w.start >= windowMs) {
        windows.set(key, { start: t, count: 1 });
        return true;
      }
      w.count += 1;
      return w.count <= limit;
    },
  };
}
