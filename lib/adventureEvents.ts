// Server-side "this adventure changed" signal for the forum's cards (SSE route
// app/api/embed/adventures/[topicId]/events). One MongoDB change stream per
// process, opened on demand, fans out to in-memory listeners keyed by topic.
// Events carry no data: the client reads /status again.

/**
 * 'posts': only the post watch cache (`postWatch*`) changed; 'data': anything
 * else. The cards ignore 'posts'; the per-user alert stream hears both.
 */
export type AdventureChangeKind = 'posts' | 'data';

export type AdventureListener = (kind: AdventureChangeKind) => void;

/**
 * `topicId` null: "anything may have changed" (the stream (re)opened, or a
 * change of unknown topic).
 */
export type AdventureAllListener = (
  topicId: number | null,
  kind: AdventureChangeKind
) => void;

export interface IChangeHandle {
  close(): void;
}

export interface IChangeSource {
  /**
   * Starts watching. `onChange(null)` means "something changed, topic unknown"
   * (e.g. a deletion): every subscribed topic is notified (as 'data').
   */
  open(handlers: {
    onChange: (topicId: number | null, kind: AdventureChangeKind) => void;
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
  maxPerUser?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
}

export interface IAdventureEvents {
  /** Returns the unsubscribe function, or null when a limit is exceeded. */
  subscribe(topicId: number, listener: AdventureListener): (() => void) | null;
  /**
   * Per-user stream: notified when any of `topicIds` changes (or on an unknown
   * topic). Max `maxPerUser` per user; counts in the total, not per topic.
   * Returns the unsubscribe function, or null when a limit is exceeded.
   */
  subscribeUser(
    userId: number,
    topicIds: number[],
    listener: AdventureListener
  ): (() => void) | null;
  /**
   * Notified of every topic (debounced) and with `null` each time the stream
   * (re)opens. Counts in the total limit.
   */
  subscribeAll(listener: AdventureAllListener): (() => void) | null;
  stats(): { total: number; topics: number; streamOpen: boolean };
  shutdown(): void;
}

export const DEFAULT_DEBOUNCE_MS = 250;
export const DEFAULT_CLOSE_DELAY_MS = 10_000;
export const MAX_SUBSCRIBERS = 500;
export const MAX_SUBSCRIBERS_PER_TOPIC = 20;
export const MAX_SUBSCRIBERS_PER_USER = 4;

export function createAdventureEvents(
  options: IAdventureEventsOptions
): IAdventureEvents {
  const {
    source,
    debounceMs = DEFAULT_DEBOUNCE_MS,
    closeDelayMs = DEFAULT_CLOSE_DELAY_MS,
    maxTotal = MAX_SUBSCRIBERS,
    maxPerTopic = MAX_SUBSCRIBERS_PER_TOPIC,
    maxPerUser = MAX_SUBSCRIBERS_PER_USER,
    reconnectBaseMs = 1000,
    reconnectMaxMs = 60_000,
  } = options;

  const listeners = new Map<number, Set<AdventureListener>>();
  interface IPending {
    timer: ReturnType<typeof setTimeout>;
    kind: AdventureChangeKind;
  }
  interface IUserEntry {
    topics: Set<number>;
    listener: AdventureListener;
  }
  const debounce = new Map<number, IPending>();
  const userEntries = new Map<number, Set<IUserEntry>>();
  const userDebounce = new Map<IUserEntry, IPending>();
  const allListeners = new Set<AdventureAllListener>();
  const allDebounce = new Map<number, IPending>();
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

  const call = (listener: AdventureListener, kind: AdventureChangeKind) => {
    try {
      listener(kind);
    } catch {
      // A broken listener must not stop the others.
    }
  };

  const fire = (topicId: number) => {
    const pending = debounce.get(topicId);
    debounce.delete(topicId);
    const set = listeners.get(topicId);
    if (!set || !pending) return;
    for (const listener of [...set]) call(listener, pending.kind);
  };

  const fireUser = (entry: IUserEntry) => {
    const pending = userDebounce.get(entry);
    userDebounce.delete(entry);
    if (pending) call(entry.listener, pending.kind);
  };

  const callAll = (topicId: number | null, kind: AdventureChangeKind) => {
    for (const listener of [...allListeners]) {
      try {
        listener(topicId, kind);
      } catch {
        // A broken listener must not stop the others.
      }
    }
  };

  const fireAll = (topicId: number) => {
    const pending = allDebounce.get(topicId);
    allDebounce.delete(topicId);
    if (pending) callAll(topicId, pending.kind);
  };

  // Trailing debounce; a burst reports 'data' if any event in it was 'data'.
  const schedule = <K>(
    map: Map<K, IPending>,
    key: K,
    kind: AdventureChangeKind,
    run: (key: K) => void
  ) => {
    const pending = map.get(key);
    if (pending) {
      if (kind === 'data') pending.kind = 'data';
      return;
    }
    const timer = setTimeout(() => run(key), debounceMs);
    timer.unref?.();
    map.set(key, { timer, kind });
  };

  const notify = (topicId: number, kind: AdventureChangeKind) => {
    if (listeners.has(topicId)) schedule(debounce, topicId, kind, fire);
    if (allListeners.size) schedule(allDebounce, topicId, kind, fireAll);
    for (const set of userEntries.values()) {
      for (const entry of set) {
        if (entry.topics.has(topicId))
          schedule(userDebounce, entry, kind, fireUser);
      }
    }
  };

  const notifyAll = () => {
    for (const topicId of listeners.keys()) {
      schedule(debounce, topicId, 'data', fire);
      for (const set of userEntries.values()) {
        for (const entry of set) {
          if (entry.topics.has(topicId))
            schedule(userDebounce, entry, 'data', fireUser);
        }
      }
    }
    for (const set of userEntries.values()) {
      for (const entry of set) schedule(userDebounce, entry, 'data', fireUser);
    }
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
        onChange: (topicId, kind) => {
          if (mine !== generation) return;
          if (topicId === null) {
            notifyAll();
            callAll(null, 'data');
          } else notify(topicId, kind);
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
        callAll(null, 'data');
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
      const pending = debounce.get(topicId);
      if (pending) clearTimeout(pending.timer);
      debounce.delete(topicId);
    }
    maybeScheduleClose();
  };

  const unsubscribeUser = (userId: number, entry: IUserEntry) => {
    const set = userEntries.get(userId);
    if (!set || !set.delete(entry)) return;
    total -= 1;
    if (set.size === 0) userEntries.delete(userId);
    const pending = userDebounce.get(entry);
    if (pending) clearTimeout(pending.timer);
    userDebounce.delete(entry);
    maybeScheduleClose();
  };

  function maybeScheduleClose() {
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
  }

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
    subscribeUser(userId, topicIds, listener) {
      const set = userEntries.get(userId);
      if (total >= maxTotal || (set?.size ?? 0) >= maxPerUser) return null;
      const entry: IUserEntry = { topics: new Set(topicIds), listener };
      if (set) set.add(entry);
      else userEntries.set(userId, new Set([entry]));
      total += 1;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      ensureOpen();
      return () => unsubscribeUser(userId, entry);
    },
    subscribeAll(listener) {
      if (total >= maxTotal || allListeners.has(listener)) return null;
      allListeners.add(listener);
      total += 1;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      if (handle) listener(null, 'data');
      else ensureOpen();
      return () => {
        if (!allListeners.delete(listener)) return;
        total -= 1;
        maybeScheduleClose();
      };
    },
    stats() {
      return { total, topics: listeners.size, streamOpen: handle !== null };
    },
    shutdown() {
      if (closeTimer) clearTimeout(closeTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      closeTimer = reconnectTimer = null;
      for (const p of debounce.values()) clearTimeout(p.timer);
      for (const p of userDebounce.values()) clearTimeout(p.timer);
      for (const p of allDebounce.values()) clearTimeout(p.timer);
      debounce.clear();
      userDebounce.clear();
      allDebounce.clear();
      allListeners.clear();
      listeners.clear();
      userEntries.clear();
      total = 0;
      failures = 0;
      needsResync = false;
      closeStream();
    },
  };
}

// ── MongoDB source ───────────────────────────────────────

/**
 * 'posts' when an update touched only `postWatch*` fields (the post watch's
 * cache); anything else, including a missing description, is 'data'.
 */
export function changeKind(event: unknown): AdventureChangeKind {
  if (!event || typeof event !== 'object') return 'data';
  const desc = (
    event as {
      operationType?: string;
      updateDescription?: {
        updatedFields?: Record<string, unknown>;
        removedFields?: string[];
      };
    }
  ).updateDescription;
  if ((event as { operationType?: string }).operationType !== 'update')
    return 'data';
  if (!desc) return 'data';
  const keys = [
    ...Object.keys(desc.updatedFields ?? {}),
    ...(desc.removedFields ?? []),
  ];
  return keys.length > 0 && keys.every((k) => k.startsWith('postWatch'))
    ? 'posts'
    : 'data';
}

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
            'updateDescription.updatedFields': 1,
            'updateDescription.removedFields': 1,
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
      onChange(typeof topic === 'number' ? topic : null, changeKind(event));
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
