// Server-side "this adventure changed" signal for the forum's cards (SSE route
// app/api/embed/adventures/[topicId]/events). One MongoDB change stream per
// process, opened on demand, fans out to in-memory listeners keyed by topic.
// Events carry no data: the client reads /status again.

export type AdventureListener = () => void;

export interface IChangeHandle {
  close(): void;
}

export interface IChangeSource {
  /**
   * Starts watching. `onChange(null)` means "something changed, topic unknown"
   * (e.g. a deletion): every subscribed topic is notified.
   */
  open(handlers: {
    onChange: (topicId: number | null) => void;
    onEnd: (error?: unknown) => void;
  }): Promise<IChangeHandle>;
}

export interface IAdventureEventsOptions {
  source: IChangeSource;
  /** Trailing debounce per topic. */
  debounceMs?: number;
  /** How long the stream stays open after the last subscriber left. */
  closeDelayMs?: number;
  maxTotal?: number;
  maxPerTopic?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
}

export interface IAdventureEvents {
  /** Returns the unsubscribe function, or null when a limit is exceeded. */
  subscribe(topicId: number, listener: AdventureListener): (() => void) | null;
  stats(): { total: number; topics: number; streamOpen: boolean };
  shutdown(): void;
}

export const DEFAULT_DEBOUNCE_MS = 250;
export const DEFAULT_CLOSE_DELAY_MS = 10_000;
export const MAX_SUBSCRIBERS = 500;
export const MAX_SUBSCRIBERS_PER_TOPIC = 20;

export function createAdventureEvents(
  options: IAdventureEventsOptions
): IAdventureEvents {
  const {
    source,
    debounceMs = DEFAULT_DEBOUNCE_MS,
    closeDelayMs = DEFAULT_CLOSE_DELAY_MS,
    maxTotal = MAX_SUBSCRIBERS,
    maxPerTopic = MAX_SUBSCRIBERS_PER_TOPIC,
    reconnectBaseMs = 1000,
    reconnectMaxMs = 60_000,
  } = options;

  const listeners = new Map<number, Set<AdventureListener>>();
  const debounce = new Map<number, ReturnType<typeof setTimeout>>();
  let total = 0;
  let handle: IChangeHandle | null = null;
  let opening = false;
  // Bumped whenever the current stream is abandoned: late callbacks are ignored.
  let generation = 0;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let needsResync = false;
  let warned = false;

  const fire = (topicId: number) => {
    debounce.delete(topicId);
    const set = listeners.get(topicId);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        listener();
      } catch {
        // A broken listener must not stop the others.
      }
    }
  };

  const notify = (topicId: number) => {
    if (!listeners.has(topicId) || debounce.has(topicId)) return;
    const timer = setTimeout(() => fire(topicId), debounceMs);
    timer.unref?.();
    debounce.set(topicId, timer);
  };

  const notifyAll = () => {
    for (const topicId of listeners.keys()) notify(topicId);
  };

  const closeStream = () => {
    generation += 1;
    const current = handle;
    handle = null;
    try {
      current?.close();
    } catch {
      // Already closed.
    }
  };

  const scheduleReconnect = () => {
    if (reconnectTimer || total === 0) return;
    failures += 1;
    needsResync = true;
    const wait = Math.min(
      reconnectBaseMs * 2 ** (failures - 1),
      reconnectMaxMs
    );
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      ensureOpen();
    }, wait);
    reconnectTimer.unref?.();
  };

  const ensureOpen = () => {
    if (handle || opening || reconnectTimer || total === 0) return;
    opening = true;
    const mine = generation;
    source
      .open({
        onChange: (topicId) => {
          if (mine !== generation) return;
          if (topicId === null) notifyAll();
          else notify(topicId);
        },
        onEnd: (error) => {
          if (mine !== generation) return;
          if (error && !warned) {
            warned = true;
            console.warn('Adventure change stream ended:', error);
          }
          closeStream();
          scheduleReconnect();
        },
      })
      .then((opened) => {
        opening = false;
        if (mine !== generation) {
          // Abandoned while opening.
          try {
            opened.close();
          } catch {
            // Already closed.
          }
          return;
        }
        handle = opened;
        failures = 0;
        warned = false;
        // Changes made while the stream was down were not seen.
        if (needsResync) {
          needsResync = false;
          notifyAll();
        }
      })
      .catch((error: unknown) => {
        opening = false;
        if (mine !== generation) return;
        if (!warned) {
          warned = true;
          console.warn('Adventure change stream unavailable:', error);
        }
        scheduleReconnect();
      });
  };

  const unsubscribe = (topicId: number, listener: AdventureListener) => {
    const set = listeners.get(topicId);
    if (!set || !set.delete(listener)) return;
    total -= 1;
    if (set.size === 0) {
      listeners.delete(topicId);
      const timer = debounce.get(topicId);
      if (timer) clearTimeout(timer);
      debounce.delete(topicId);
    }
    if (total === 0 && !closeTimer) {
      closeTimer = setTimeout(() => {
        closeTimer = null;
        if (total > 0) return;
        closeStream();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = null;
        failures = 0;
        needsResync = false;
      }, closeDelayMs);
      closeTimer.unref?.();
    }
  };

  return {
    subscribe(topicId, listener) {
      const set = listeners.get(topicId);
      if (total >= maxTotal || (set?.size ?? 0) >= maxPerTopic) return null;
      if (set) set.add(listener);
      else listeners.set(topicId, new Set([listener]));
      total += 1;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      ensureOpen();
      return () => unsubscribe(topicId, listener);
    },
    stats() {
      return { total, topics: listeners.size, streamOpen: handle !== null };
    },
    shutdown() {
      if (closeTimer) clearTimeout(closeTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      closeTimer = reconnectTimer = null;
      for (const timer of debounce.values()) clearTimeout(timer);
      debounce.clear();
      listeners.clear();
      total = 0;
      failures = 0;
      needsResync = false;
      closeStream();
    },
  };
}

// ── MongoDB source ───────────────────────────────────────

/** Watches the adventures collection (needs a replica set, e.g. Atlas). */
export const mongoChangeSource: IChangeSource = {
  async open({ onChange, onEnd }) {
    const { connectDB } = await import('./db');
    await connectDB();
    const { default: Adventure } = await import('../db/adventures/adventures');
    const stream = Adventure.watch(
      [
        {
          $match: {
            operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
          },
        },
        {
          $project: {
            operationType: 1,
            documentKey: 1,
            'fullDocument.forumTopicId': 1,
          },
        },
      ],
      // The lookup is only to learn the topic of an update.
      { fullDocument: 'updateLookup' }
    );
    let ended = false;
    const end = (error?: unknown) => {
      if (ended) return;
      ended = true;
      onEnd(error);
    };
    stream.on('change', (event: unknown) => {
      const topic = (event as { fullDocument?: { forumTopicId?: unknown } })
        .fullDocument?.forumTopicId;
      onChange(typeof topic === 'number' ? topic : null);
    });
    stream.on('error', (error: unknown) => end(error ?? new Error('error')));
    stream.on('close', () => end());
    return {
      close() {
        ended = true;
        stream.close().catch(() => undefined);
      },
    };
  },
};

// ── Per-process singleton (survives dev HMR) ─────────────

declare global {
  var __ifdbAdventureEvents: IAdventureEvents | undefined;
}

export function adventureEvents(): IAdventureEvents {
  globalThis.__ifdbAdventureEvents ??= createAdventureEvents({
    source: mongoChangeSource,
  });
  return globalThis.__ifdbAdventureEvents;
}
