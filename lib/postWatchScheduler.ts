// In-memory scheduler of topic reads triggered by "poke"s from the forum.
// One read at a time per topic; a poke during a read, or within `minGapMs` of
// the last one, yields exactly ONE extra read afterwards; at most
// `maxConcurrent` reads per process; one retry after a transient failure.
// A poke means somebody just posted, so a read that finds nothing new is read
// again later: the forum can serve an old copy of the page for some minutes.
// Time and timers are injectable for tests.

export type PostWatchRunResult = 'done' | 'retry' | 'unchanged';

export interface IPostWatchSchedulerOptions {
  run: (topicId: number) => Promise<PostWatchRunResult>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  minGapMs?: number;
  maxConcurrent?: number;
  retryMs?: number;
  /** Waits between the reads that follow one that found nothing new. */
  followUpMs?: number[];
}

export interface IPostWatchScheduler {
  poke(topicId: number): void;
  stats(): { running: number; queued: number; topics: number };
  shutdown(): void;
}

interface ITopicState {
  running: boolean;
  /** A read is wanted (after the current one / the gap). */
  pending: boolean;
  queued: boolean;
  lastFinish: number | null;
  timer: unknown | null;
  retryTimer: unknown | null;
  retried: boolean;
  followTimer: unknown | null;
  /** Follow-up reads already made since the last poke. */
  followUps: number;
}

export const POKE_MIN_GAP_MS = 5000;
export const POKE_MAX_CONCURRENT = 2;
export const POKE_RETRY_MS = 10_000;
/** 30 s, 2 min and 6 min after the first read. */
export const POKE_FOLLOW_UP_MS = [30_000, 90_000, 240_000];

export function createPostWatchScheduler(
  options: IPostWatchSchedulerOptions
): IPostWatchScheduler {
  const {
    run,
    now = Date.now,
    setTimer = (fn: () => void, ms: number) => {
      const handle = setTimeout(fn, ms);
      handle.unref?.();
      return handle;
    },
    clearTimer = (handle: unknown) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>),
    minGapMs = POKE_MIN_GAP_MS,
    maxConcurrent = POKE_MAX_CONCURRENT,
    retryMs = POKE_RETRY_MS,
    followUpMs = POKE_FOLLOW_UP_MS,
  } = options;

  const states = new Map<number, ITopicState>();
  const waiting: number[] = [];
  let running = 0;
  let closed = false;

  const stateOf = (topicId: number): ITopicState => {
    let s = states.get(topicId);
    if (!s) {
      s = {
        running: false,
        pending: false,
        queued: false,
        lastFinish: null,
        timer: null,
        retryTimer: null,
        retried: false,
        followTimer: null,
        followUps: 0,
      };
      states.set(topicId, s);
    }
    return s;
  };

  const prune = () => {
    const t = now();
    for (const [id, s] of states) {
      if (
        !s.running &&
        !s.pending &&
        !s.queued &&
        !s.timer &&
        !s.retryTimer &&
        !s.followTimer &&
        (s.lastFinish === null || t - s.lastFinish >= minGapMs)
      ) {
        states.delete(id);
      }
    }
  };

  const drain = () => {
    while (running < maxConcurrent && waiting.length) {
      const id = waiting.shift()!;
      const s = states.get(id);
      if (!s || !s.queued) continue;
      s.queued = false;
      start(id);
    }
  };

  const start = (topicId: number) => {
    const s = stateOf(topicId);
    if (closed || s.running) return;
    if (running >= maxConcurrent) {
      if (!s.queued) {
        s.queued = true;
        waiting.push(topicId);
      }
      return;
    }
    s.running = true;
    s.pending = false;
    running += 1;
    void run(topicId)
      .catch((): PostWatchRunResult => 'retry')
      .then((result) => {
        s.running = false;
        s.lastFinish = now();
        running -= 1;
        if (closed) return;
        if (result === 'retry' && !s.retried) {
          s.retried = true;
          if (!s.retryTimer) {
            s.retryTimer = setTimer(() => {
              s.retryTimer = null;
              start(topicId);
            }, retryMs);
          }
        } else {
          s.retried = false;
          if (s.retryTimer) {
            clearTimer(s.retryTimer);
            s.retryTimer = null;
          }
        }
        if (
          result === 'unchanged' &&
          !s.pending &&
          !s.followTimer &&
          s.followUps < followUpMs.length
        ) {
          s.followTimer = setTimer(() => {
            s.followTimer = null;
            start(topicId);
          }, followUpMs[s.followUps++]);
        }
        if (s.pending) schedule(topicId);
        drain();
      });
  };

  // Starts now, or after the gap since the last read finished.
  const schedule = (topicId: number) => {
    const s = stateOf(topicId);
    if (s.running || s.timer || s.queued) {
      s.pending = true;
      return;
    }
    const wait =
      s.lastFinish === null ? 0 : Math.max(0, s.lastFinish + minGapMs - now());
    if (wait <= 0) {
      start(topicId);
      return;
    }
    s.pending = true;
    s.timer = setTimer(() => {
      s.timer = null;
      start(topicId);
    }, wait);
  };

  return {
    poke(topicId) {
      if (closed) return;
      prune();
      const s = stateOf(topicId);
      // A fresh poke supersedes a scheduled retry: the read it triggers is it.
      if (s.retryTimer) {
        clearTimer(s.retryTimer);
        s.retryTimer = null;
        s.retried = false;
      }
      // Someone posted again: the follow-ups start over after this read.
      if (s.followTimer) {
        clearTimer(s.followTimer);
        s.followTimer = null;
      }
      s.followUps = 0;
      schedule(topicId);
    },
    stats() {
      return { running, queued: waiting.length, topics: states.size };
    },
    shutdown() {
      closed = true;
      for (const s of states.values()) {
        if (s.timer) clearTimer(s.timer);
        if (s.retryTimer) clearTimer(s.retryTimer);
        if (s.followTimer) clearTimer(s.followTimer);
      }
      states.clear();
      waiting.length = 0;
    },
  };
}
