/**
 * Sends the adventure alerts to the external channels. Driven by the change
 * stream (no polling); the delivery is recorded before the send, so a repeated
 * event, a second process or a restart does not send it twice. Nothing here
 * can fail the bell: it only reads the adventures.
 *
 * A `send` channel gets one message per subscriber. A `broadcast` channel is
 * shared: it gets every alert, and its subscribers only decide who is
 * mentioned.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import AlertChannel from '../db/alertChannels/alertChannels';
import AlertDelivery from '../db/alertDeliveries/alertDeliveries';
import type { IAlertDelivery } from '../db/alertDeliveries/alertDelivery';
import {
  createAdventureEvents,
  mongoChangeSource,
  type IAdventureEvents,
} from '../lib/adventureEvents';
import { expectedPlayers } from '../lib/adventurePostRound';
import { alertSummary, alertText, type AlertEventKind } from '../lib/alertText';
import {
  alertAdapters,
  type AlertAdapterRegistry,
} from '../lib/alertChannels/registry';
import type {
  AlertSendResult,
  IAlertAdapter,
  IAlertBroadcast,
  IAlertChannelTarget,
  IAlertMessage,
} from '../lib/alertChannels/types';
import { connectDB } from '../lib/db';
import {
  ALERT_ADVENTURE_FIELDS,
  buildAdventureAlerts,
  loadAlertSheets,
  watcherSheets,
  type IAdventureAlert,
  type IAlertAdventure,
} from './adventureAlerts.service';
import {
  advanceMarks,
  DONE_TTL_MS,
  ensureAlertIndexes,
  entryKey,
  isKeyed,
  isReadable,
  isStateKind,
  joinTopic,
  PENDING_TTL_MS,
  toPayload,
} from './alertChannels.service';
import {
  FEED_MAX_AGE_MS,
  feedHeartbeat,
  HEARTBEAT_MS,
  observeFeed,
  queueStartNotice,
  START_NOTICE_DELAY_MS,
} from './alertFeed.service';
import { getPostWatchScheduler } from './adventurePostWatch.service';

export const SEND_TIMEOUT_MS = 10_000;
export const LEASE_MS = 30_000;
export const MAX_ATTEMPTS = 4;
export const BACKOFF_MS = [5_000, 30_000, 120_000];
const MAX_RETRY_WAIT_MS = 60 * 60 * 1000;
/**
 * A grouped send of unknown outcome (the process died) is only repeated while
 * the provider still recognises its nonce; later it could notify twice.
 */
export const NONCE_WINDOW_MS = 2 * 60_000;
export const START_BACKOFF_MIN_MS = 5_000;
export const START_BACKOFF_MAX_MS = 5 * 60_000;
/** The DB tests share the database: their topics stay out of the real channel. */
export const TEST_TOPIC_FLOOR = 990_000_000;

type BroadcastAdapter = Extract<IAlertAdapter, { broadcast: unknown }>;
type SingleAdapter = Extract<IAlertAdapter, { send: unknown }>;
type Claimed = Pick<
  IAlertDelivery,
  'kind' | 'alertKey' | 'payload' | 'attempts' | 'channelId'
> & { _id: Types.ObjectId };

export interface IAlertDispatcherOptions {
  adapters?: AlertAdapterRegistry;
  events?: IAdventureEvents;
  sendTimeoutMs?: number;
  leaseMs?: number;
  backoffMs?: number[];
  /** Extra filter on channels (tests stay within their own data). */
  channelScope?: Record<string, unknown>;
  /** Ledger of the shared channel (tests use their own). */
  feedName?: string;
  /** Topics the shared channel announces. */
  feedTopic?: (topicId: number) => boolean;
  /** Asks for the first read of a topic nobody has read yet. */
  requestRead?: (topicId: number) => void;
  /** Older unsent messages of the shared channel are dropped. */
  feedMaxAgeMs?: number;
  /** Wait for the party to be put together before "adventure started". */
  startNoticeDelayMs?: number;
  /** Topics of the catch-up pass made when the stream (re)opens. */
  listTopicIds?: () => Promise<number[]>;
}

export interface IAlertDispatcher {
  /** Never rejects; calls for the same topic run one after another. */
  dispatchTopic(topicId: number): Promise<void>;
  sweep(): Promise<void>;
  start(): void;
  stop(): void;
}

const errorCode = (error: unknown): string => {
  const e = error as { code?: unknown; name?: unknown };
  return String(e?.code ?? e?.name ?? 'error').slice(0, 60);
};

const log = (what: string, code: string, channel?: IAlertChannelTarget) =>
  console.warn(
    `[alerts] ${what} ${channel ? `${String(channel._id)} ${channel.type} ` : ''}${code}`
  );

async function listOpenTopicIds(): Promise<number[]> {
  const [active, waiting] = await Promise.all([
    Adventure.distinct('forumTopicId', { status: 'active' }),
    AlertDelivery.distinct('topicId', {
      state: { $in: ['pending', 'sending'] },
    }),
  ]);
  return [...new Set([...active, ...waiting])] as number[];
}

const wants = (
  channel: IAlertChannelTarget,
  kind: AlertEventKind,
  topicId: number
) =>
  (channel.kinds as AlertEventKind[]).includes(kind) &&
  !channel.mutedTopicIds.includes(topicId);

/** Creates the deliveries of what is new for the channel. */
async function record(
  channel: IAlertChannelTarget,
  topicId: number,
  derived: IAdventureAlert[]
): Promise<void> {
  const mark = channel.marks?.[String(topicId)];
  const known = channel.stateKeys?.[String(topicId)] ?? [];
  const mine = derived
    .filter((a) => a.forUserId === channel.forumUserId)
    .sort((a, b) => a.postId - b.postId);
  let top = 0;
  const newKeys: string[] = [];
  for (const item of mine) {
    const keyed = isKeyed(item);
    // A state alert may become true without a new post (participants changed),
    // so only an older post (e.g. after a deletion) rules it out.
    if (
      mark !== undefined &&
      (keyed ? item.postId < mark : item.postId <= mark)
    )
      continue;
    if (keyed && known.includes(item.alert.id)) continue;
    if (wants(channel, item.alert.kind, topicId)) {
      try {
        await AlertDelivery.create({
          channelId: channel._id,
          forumUserId: channel.forumUserId,
          alertKey: item.alert.id,
          kind: item.alert.kind,
          topicId,
          payload: toPayload(item),
          state: 'pending',
          attempts: 0,
          expiresAt: new Date(Date.now() + PENDING_TTL_MS),
        });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    top = Math.max(top, item.postId);
    if (keyed) newKeys.push(item.alert.id);
  }
  if (top) await advanceMarks(channel._id, topicId, top, newKeys);
}

const buildMessage = (
  channel: IAlertChannelTarget,
  claimed: Pick<IAlertDelivery, 'alertKey' | 'payload'>[]
): IAlertMessage => {
  const items = claimed
    .map((d) => d.payload)
    .sort((a, b) => a.roundPostId - b.roundPostId || a.postId - b.postId);
  const newest = items[items.length - 1];
  return {
    topicId: newest.topicId,
    topicTitle: newest.topicTitle,
    path: newest.path,
    text: alertText(items),
    items,
    dedupeKey: createHash('sha256')
      .update(
        [String(channel._id), ...claimed.map((d) => d.alertKey).sort()].join()
      )
      .digest('hex')
      .slice(0, 24),
  };
};

export function createAlertDispatcher(
  options: IAlertDispatcherOptions = {}
): IAlertDispatcher {
  const {
    sendTimeoutMs = SEND_TIMEOUT_MS,
    leaseMs = LEASE_MS,
    backoffMs = BACKOFF_MS,
    channelScope = {},
    feedName = 'discord',
    feedMaxAgeMs = FEED_MAX_AGE_MS,
    startNoticeDelayMs = START_NOTICE_DELAY_MS,
    feedTopic = (topicId: number) => topicId < TEST_TOPIC_FLOOR,
    requestRead = (topicId: number) => {
      if (topicId < TEST_TOPIC_FLOOR) getPostWatchScheduler().poke(topicId);
    },
    listTopicIds = listOpenTopicIds,
  } = options;
  const adapters = () => options.adapters ?? alertAdapters();

  const queues = new Map<number, Promise<void>>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let events: IAdventureEvents | null = null;
  let unsubscribe: (() => void) | null = null;
  let stopped = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let sweeping: Promise<void> | null = null;
  let sweepAgain = false;

  const guard = async (
    call: (signal: AbortSignal) => Promise<AlertSendResult>
  ): Promise<AlertSendResult> => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        call(abort.signal),
        new Promise<AlertSendResult>((resolve) => {
          timer = setTimeout(() => {
            abort.abort();
            resolve({ retry: true, code: 'timeout' });
          }, sendTimeoutMs);
        }),
      ]);
    } catch (error) {
      return { retry: true, code: errorCode(error) };
    } finally {
      clearTimeout(timer);
    }
  };

  const done = () => new Date(Date.now() + DONE_TTL_MS);

  /** Deliveries that may be taken now. */
  const eligible = (now: Date) => [
    {
      state: 'pending' as const,
      $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }],
    },
    { state: 'sending' as const, leaseUntil: { $lte: now } },
  ];

  const claim = async (
    scope: Record<string, unknown>,
    now: Date,
    extra: { batchId?: string } = {}
  ) => {
    const leaseToken = randomUUID();
    await AlertDelivery.updateMany(
      { ...scope, $or: eligible(now) },
      {
        $set: {
          state: 'sending',
          leaseToken,
          leaseUntil: new Date(now.getTime() + leaseMs),
          ...extra,
        },
        $inc: { attempts: 1 },
      }
    );
    const claimed = await AlertDelivery.find({
      ...scope,
      state: 'sending',
      leaseToken,
    }).lean<Claimed[]>();
    return { claimed, leaseToken };
  };

  // Filtering by the token keeps a process that lost the lease from writing.
  const held = (docs: Claimed[], leaseToken: string) => ({
    _id: { $in: docs.map((d) => d._id) },
    leaseToken,
    state: 'sending' as const,
  });

  const dropStale = async (docs: Claimed[], leaseToken: string) => {
    if (!docs.length) return;
    await AlertDelivery.updateMany(held(docs, leaseToken), {
      $set: { state: 'baseline', expiresAt: done() },
    });
  };

  const settle = async (
    result: AlertSendResult,
    live: Claimed[],
    leaseToken: string,
    channels: IAlertChannelTarget[]
  ) => {
    const ids = { _id: { $in: channels.map((c) => c._id) } };
    if (result === 'sent') {
      await AlertDelivery.updateMany(held(live, leaseToken), {
        $set: { state: 'sent', expiresAt: done() },
      });
      if (channels.some((c) => c.lastError)) {
        await AlertChannel.updateMany(ids, { $unset: { lastError: 1 } });
      }
    } else if (result === 'deferred') {
      await AlertDelivery.updateMany(held(live, leaseToken), {
        $set: { state: 'pending' },
        $unset: { nextAttemptAt: 1 },
        $inc: { attempts: -1 },
      });
    } else {
      const code = result.code ?? 'retry';
      log('send', code, channels.length === 1 ? channels[0] : undefined);
      // A misconfigured server channel is nobody's account problem.
      if (code !== 'discord-config') {
        await AlertChannel.updateMany(ids, { $set: { lastError: code } });
      }
      // One wait for the whole message, so that it is retried as one.
      const attempts = Math.max(...live.map((d) => d.attempts));
      const wait = Math.min(
        Math.max(backoffMs[attempts - 1] ?? 0, result.afterMs ?? 0),
        MAX_RETRY_WAIT_MS
      );
      await AlertDelivery.updateMany(
        held(live, leaseToken),
        attempts >= MAX_ATTEMPTS
          ? { $set: { state: 'failed', expiresAt: done() } }
          : {
              $set: {
                state: 'pending',
                nextAttemptAt: new Date(Date.now() + wait),
              },
            }
      );
    }
  };

  const giveUp = async (scope: Record<string, unknown>, now: Date) => {
    await AlertDelivery.updateMany(
      {
        ...scope,
        state: 'sending',
        leaseUntil: { $lte: now },
        attempts: { $gte: MAX_ATTEMPTS },
      },
      { $set: { state: 'failed', expiresAt: done() } }
    );
  };

  /** One message per subscriber. */
  const flush = async (
    adapter: SingleAdapter,
    channel: IAlertChannelTarget,
    topicId: number,
    derived: IAdventureAlert[]
  ) => {
    const now = new Date();
    const scope = { channelId: channel._id, topicId };
    await giveUp(scope, now);
    const { claimed, leaseToken } = await claim(scope, now);
    if (!claimed.length) return;

    // "Só falta você" must still be true when it leaves.
    const current = new Set(
      derived
        .filter((a) => a.forUserId === channel.forumUserId)
        .map((a) => a.alert.id)
    );
    const stale = claimed.filter(
      (d) =>
        !wants(channel, d.kind, topicId) ||
        (isStateKind(d.kind) && !current.has(d.alertKey))
    );
    const live = claimed.filter((d) => !stale.includes(d));
    await dropStale(stale, leaseToken);
    if (!live.length) return;

    const message = buildMessage(channel, live);
    const result = await guard((signal) =>
      adapter.send(channel, message, { signal })
    );
    await settle(result, live, leaseToken, [channel]);
  };

  /** One message of the shared channel, mentioning who is concerned. */
  const sendBatch = async (
    adapter: BroadcastAdapter,
    channels: IAlertChannelTarget[],
    topicId: number,
    batchId: string,
    ids: Types.ObjectId[],
    derived: IAdventureAlert[]
  ) => {
    const { claimed, leaseToken } = await claim(
      { _id: { $in: ids } },
      new Date(),
      { batchId }
    );
    if (!claimed.length) return;
    // Still true: same round, same posts.
    const current = new Set(derived.map((a) => a.alert.id));
    const stale = claimed.filter((d) => !current.has(d.alertKey));
    const live = claimed.filter((d) => !stale.includes(d));
    await dropStale(stale, leaseToken);
    if (!live.length) return;

    const keys = new Set(live.map((d) => d.alertKey));
    const concerned = channels.filter(
      (c) =>
        c.discord &&
        derived.some(
          (a) =>
            a.forUserId === c.forumUserId &&
            keys.has(a.alert.id) &&
            wants(c, a.alert.kind, topicId)
        )
    );
    const state = derived.find((a) => isStateKind(a.alert.kind));
    const summary = alertSummary([
      ...live.map((d) => d.payload),
      ...(state ? [toPayload(state)] : []),
    ]);
    // Notified of the state itself: only who it is about and wants it.
    const about =
      state && keys.has(state.alert.id)
        ? concerned.find(
            (c) =>
              c.forumUserId === state.forUserId &&
              wants(c, state.alert.kind, topicId)
          )
        : undefined;
    const newest = [...live].sort(
      (a, b) => a.payload.postId - b.payload.postId
    )[live.length - 1].payload;
    const message: IAlertBroadcast = {
      topicId,
      topicTitle: newest.topicTitle,
      path: newest.path,
      sentence: summary.sentence,
      mentions: [...new Set(concerned.map((c) => c.discord!.userId))],
      ...(state && summary.state
        ? {
            state: {
              kind: summary.state,
              ...(about ? { userId: about.discord!.userId } : {}),
              ...(state.missingName ? { name: state.missingName } : {}),
            },
          }
        : {}),
      dedupeKey: createHash('sha256')
        .update(`${topicId}:${batchId}`)
        .digest('hex')
        .slice(0, 24),
    };
    const result = await guard((signal) =>
      adapter.broadcast(message, { signal })
    );
    await settle(result, live, leaseToken, concerned);
  };

  /** `players` is null once the adventure is no longer active. */
  const sendStart = async (
    adapter: BroadcastAdapter,
    channels: IAlertChannelTarget[],
    topicId: number,
    batchId: string,
    ids: Types.ObjectId[],
    players: Set<number> | null
  ) => {
    const { claimed, leaseToken } = await claim(
      { _id: { $in: ids } },
      new Date(),
      { batchId }
    );
    if (!claimed.length) return;
    if (!players) {
      await dropStale(claimed, leaseToken);
      return;
    }
    const { topicTitle, path, actorName } = claimed[0].payload;
    const concerned = channels.filter(
      (c) =>
        c.discord &&
        players.has(c.forumUserId) &&
        !c.mutedTopicIds.includes(topicId)
    );
    const message: IAlertBroadcast = {
      topicId,
      topicTitle,
      path,
      sentence: '',
      started: actorName ? { lastAuthor: actorName } : {},
      mentions: [...new Set(concerned.map((c) => c.discord!.userId))],
      dedupeKey: createHash('sha256')
        .update(`${topicId}:${batchId}`)
        .digest('hex')
        .slice(0, 24),
    };
    const result = await guard((signal) =>
      adapter.broadcast(message, { signal })
    );
    await settle(result, claimed, leaseToken, concerned);
  };

  /**
   * A retry keeps its batch (same nonce); what is new goes in a batch of its
   * own, never repeating what was already announced.
   */
  const flushFeed = async (
    adapter: BroadcastAdapter,
    feedId: Types.ObjectId,
    channels: IAlertChannelTarget[],
    topicId: number,
    derived: IAdventureAlert[],
    players: Set<number> | null
  ) => {
    const now = new Date();
    const scope = { channelId: feedId, topicId };
    await giveUp(scope, now);
    await AlertDelivery.updateMany(
      {
        ...scope,
        state: 'sending',
        leaseUntil: { $lte: new Date(now.getTime() - NONCE_WINDOW_MS) },
      },
      { $set: { state: 'failed', expiresAt: done() } }
    );
    // After a long outage, old news must not come out in a burst.
    await AlertDelivery.updateMany(
      {
        ...scope,
        createdAt: { $lt: new Date(now.getTime() - feedMaxAgeMs) },
        $or: eligible(now),
      },
      { $set: { state: 'baseline', expiresAt: done() } }
    );
    const waiting = await AlertDelivery.find({ ...scope, $or: eligible(now) })
      .select('batchId kind')
      .lean<
        { _id: Types.ObjectId; batchId?: string; kind: AlertEventKind }[]
      >();
    const fresh = randomUUID();
    const freshStart = randomUUID();
    const batches = new Map<string, Types.ObjectId[]>();
    const starts = new Set<string>();
    for (const d of waiting) {
      const start = d.kind === 'adventureStarted';
      const key = d.batchId ?? (start ? freshStart : fresh);
      if (start) starts.add(key);
      batches.set(key, [...(batches.get(key) ?? []), d._id]);
    }
    // "A aventura começou" goes out before what happened after it.
    const ordered = [...batches].sort(
      ([a], [b]) => Number(starts.has(b)) - Number(starts.has(a))
    );
    for (const [batchId, ids] of ordered) {
      if (starts.has(batchId)) {
        await sendStart(adapter, channels, topicId, batchId, ids, players);
      } else {
        await sendBatch(adapter, channels, topicId, batchId, ids, derived);
      }
    }
  };

  /** One-off timer for the next retry or lease expiry of the topic. */
  const scheduleNext = async (
    topicId: number,
    channelIds: Types.ObjectId[],
    wakeAt: number | null
  ) => {
    clearTimeout(timers.get(topicId));
    timers.delete(topicId);
    if (stopped || !channelIds.length) return;
    const waiting = await AlertDelivery.find({
      topicId,
      channelId: { $in: channelIds },
      $or: [
        { state: 'pending', nextAttemptAt: { $ne: null } },
        { state: 'sending' },
      ],
    })
      .select('state nextAttemptAt leaseUntil')
      .lean();
    const times = waiting
      .map((d) => (d.state === 'sending' ? d.leaseUntil : d.nextAttemptAt))
      .filter((t): t is Date => !!t)
      .map((t) => t.getTime());
    if (wakeAt) times.push(wakeAt);
    if (!times.length) return;
    const timer = setTimeout(
      () => {
        timers.delete(topicId);
        void dispatchTopic(topicId);
      },
      Math.max(Math.min(...times) - Date.now(), 0) + 20
    );
    timer.unref?.();
    timers.set(topicId, timer);
  };

  const run = async (topicId: number) => {
    const registry = adapters();
    if (stopped || !registry.size) return;
    await connectDB();
    const adv = await Adventure.findOne({
      forumTopicId: topicId,
      status: 'active',
    })
      .select(ALERT_ADVENTURE_FIELDS)
      .lean<IAlertAdventure>();
    // The first read is the starting point: without it at registration, the
    // next post would become that point and never be announced.
    if (adv && !adv.postWatch) requestRead(topicId);
    const sheets = adv ? await loadAlertSheets([adv]) : new Map();
    const derived = adv ? buildAdventureAlerts(adv, sheets) : [];
    const members = new Set<number>(
      adv
        ? [
            adv.narratorForumUserId,
            ...(adv.watchers ?? []).map((w) => w.forumUserId),
            ...[...sheets.values()].flatMap((s) =>
              s.ownerForumUserId != null ? [s.ownerForumUserId] : []
            ),
          ]
        : []
    );
    const waiting = await AlertDelivery.distinct('forumUserId', {
      topicId,
      state: { $in: ['pending', 'sending'] },
    });
    const users = [...new Set([...members, ...waiting])];
    const shared = [...registry.values()].some((a) => a.broadcast);
    if (!users.length && !shared) return;
    const channels = (await AlertChannel.find({
      $and: [
        channelScope,
        {
          forumUserId: { $in: users },
          status: 'active',
          type: { $in: [...registry.keys()] },
        },
      ],
    }).lean()) as unknown as IAlertChannelTarget[];

    /** False: the channel failed here and must not be flushed. */
    const prepare = async (channel: IAlertChannelTarget) => {
      try {
        const userId = channel.forumUserId;
        if (adv && members.has(userId) && isReadable(adv)) {
          const key = entryKey(adv, userId, sheets);
          if (channel.joined?.[String(topicId)] !== key) {
            const mine = derived.filter((a) => a.forUserId === userId);
            await joinTopic(channel, adv, mine, key);
            return true;
          }
        }
        await record(channel, topicId, derived);
        return true;
      } catch (error) {
        log('dispatch', errorCode(error), channel);
        return false;
      }
    };

    const feedIds: Types.ObjectId[] = [];
    let wakeAt: number | null = null;
    const players = adv
      ? new Set(
          expectedPlayers({
            participants: [...sheets.values(), ...watcherSheets(adv.watchers)],
            narratorUserId: adv.narratorForumUserId,
          })
        )
      : null;
    await Promise.all(
      [...registry.values()].map(async (adapter) => {
        const own = channels.filter((c) => c.type === adapter.type);
        if (adapter.broadcast) {
          if (!feedTopic(topicId)) return;
          try {
            const feedId = await observeFeed(feedName, topicId, adv, derived);
            // An unreadable topic has no feed yet but still settles the debt.
            if (adv?.startNotice && (feedId || adv.postWatch?.problem)) {
              wakeAt = await queueStartNotice(feedId, adv, startNoticeDelayMs);
            }
            if (!feedId) return;
            feedIds.push(feedId);
            await flushFeed(adapter, feedId, own, topicId, derived, players);
          } catch (error) {
            log('feed', errorCode(error));
          }
          return;
        }
        await Promise.all(
          own.map(async (channel) => {
            if (!(await prepare(channel))) return;
            await flush(adapter, channel, topicId, derived).catch(
              (error: unknown) => log('dispatch', errorCode(error), channel)
            );
          })
        );
      })
    );
    await scheduleNext(
      topicId,
      [...channels.map((c) => c._id), ...feedIds],
      wakeAt
    );
  };

  function dispatchTopic(topicId: number): Promise<void> {
    const next = (queues.get(topicId) ?? Promise.resolve())
      .then(() => run(topicId))
      .catch((error: unknown) => log('topic', errorCode(error)))
      .then(() => {
        if (queues.get(topicId) === next) queues.delete(topicId);
      });
    queues.set(topicId, next);
    return next;
  }

  function sweep(): Promise<void> {
    if (sweeping) {
      sweepAgain = true;
      return sweeping;
    }
    sweeping = (async () => {
      do {
        sweepAgain = false;
        if (stopped || !adapters().size) break;
        await connectDB();
        for (const topicId of await listTopicIds()) {
          await dispatchTopic(topicId);
        }
      } while (sweepAgain);
    })()
      .catch((error: unknown) => log('sweep', errorCode(error)))
      .finally(() => {
        sweeping = null;
      });
    return sweeping;
  }

  return {
    dispatchTopic,
    sweep,
    start() {
      if (unsubscribe) return;
      stopped = false;
      // Own instance: its stream and limits are apart from the bell's.
      events =
        options.events ??
        createAdventureEvents({
          source: mongoChangeSource,
          debounceMs: 1000,
        });
      unsubscribe = events.subscribeAll((topicId) => {
        void (topicId === null ? sweep() : dispatchTopic(topicId));
      });
      // Tells quiet days apart from the dispatcher being off.
      heartbeat = setInterval(() => {
        if (![...adapters().values()].some((a) => a.broadcast)) return;
        void feedHeartbeat(feedName).catch((error: unknown) =>
          log('heartbeat', errorCode(error))
        );
      }, HEARTBEAT_MS);
      heartbeat.unref?.();
    },
    stop() {
      stopped = true;
      unsubscribe?.();
      unsubscribe = null;
      events?.shutdown();
      events = null;
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}

// ── Per-process singleton ────────────────────────────────

declare global {
  var __ifdbAlertDispatcher: IAlertDispatcher | undefined;
}

export interface IStartAlertDispatcherOptions {
  create?: () => IAlertDispatcher;
  prepare?: () => Promise<unknown>;
  backoffMinMs?: number;
}

/** Keeps trying while the database is out: a failed boot is not final. */
export function startAlertDispatcher({
  create = createAlertDispatcher,
  prepare = () => connectDB().then(ensureAlertIndexes),
  backoffMinMs = START_BACKOFF_MIN_MS,
}: IStartAlertDispatcherOptions = {}): void {
  if (globalThis.__ifdbAlertDispatcher) return;
  const dispatcher = create();
  globalThis.__ifdbAlertDispatcher = dispatcher;
  const attempt = (n: number) => {
    prepare()
      .then(() => dispatcher.start())
      .catch((error: unknown) => {
        log('start', errorCode(error));
        const wait = Math.min(backoffMinMs * 2 ** n, START_BACKOFF_MAX_MS);
        setTimeout(() => attempt(n + 1), wait).unref?.();
      });
  };
  attempt(0);
}
