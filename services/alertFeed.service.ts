/**
 * Ledger of the shared channel: it gets every alert of an active adventure,
 * whether or not anybody subscribed. Only what appears after the first read of
 * a topic is announced, so nothing old ever floods it.
 */
import type { Types } from 'mongoose';
import Adventure from '../db/adventures/adventures';
import AlertDelivery from '../db/alertDeliveries/alertDeliveries';
import AlertFeed from '../db/alertFeeds/alertFeeds';
import { cleanActorName } from '../lib/adventurePostRound';
import {
  buildAlertPath,
  type IAdventureAlert,
  type IAlertAdventure,
} from './adventureAlerts.service';
import {
  DONE_TTL_MS,
  isKeyed,
  isReadable,
  MAX_STATE_KEYS,
  PENDING_TTL_MS,
  toPayload,
} from './alertChannels.service';

/** A dispatcher silent for longer than this starts every topic over. */
export const FEED_GAP_MS = 30 * 60_000;
export const HEARTBEAT_MS = 5 * 60_000;
/** A message that could not leave in this time is no longer news. */
export const FEED_MAX_AGE_MS = 30 * 60_000;

/** Quiet time after the last one joined before "adventure started" leaves. */
export const START_NOTICE_DELAY_MS = 2 * 60_000;
/** Past this age of the registration, the start is no longer news. */
export const START_NOTICE_MAX_AGE_MS = 60 * 60_000;

const HEARTBEAT_TOPIC = 0;

const isDuplicate = (error: unknown) =>
  (error as { code?: number })?.code === 11000;

/** Records that the feed is alive; returns when it last came back from a gap. */
export async function feedHeartbeat(name: string): Promise<Date> {
  const now = new Date();
  const write = () =>
    AlertFeed.findOneAndUpdate(
      { name, topicId: HEARTBEAT_TOPIC },
      [
        {
          $set: {
            resetAt: {
              $cond: [
                {
                  $lt: [
                    { $ifNull: ['$aliveAt', new Date(0)] },
                    new Date(now.getTime() - FEED_GAP_MS),
                  ],
                },
                now,
                '$resetAt',
              ],
            },
            aliveAt: now,
          },
        },
      ],
      { upsert: true, returnDocument: 'after', updatePipeline: true }
    ).lean();
  const beat = await write().catch((error: unknown) => {
    if (!isDuplicate(error)) throw error;
    return write();
  });
  return beat?.resetAt ?? now;
}

/**
 * Queues what is new in the topic. Returns the channel id its deliveries are
 * filed under, or null while the topic was never read.
 */
export async function observeFeed(
  name: string,
  topicId: number,
  adv: IAlertAdventure | null,
  derived: IAdventureAlert[]
): Promise<Types.ObjectId | null> {
  const resetAt = await feedHeartbeat(name);
  const filter = { name, topicId };
  const feed = await AlertFeed.findOne(filter).lean();
  if (!adv || !isReadable(adv)) {
    return (feed?._id as Types.ObjectId | undefined) ?? null;
  }

  const now = new Date();
  const entry = String(adv.rounds?.length ?? 0);
  const mark = adv.postWatch!.lastPostId;
  // One per event, whoever it is for.
  const events = [
    ...new Map(derived.map((a) => [a.alert.id, a])).values(),
  ].sort((a, b) => a.postId - b.postId);
  const stateIds = events.filter(isKeyed).map((a) => a.alert.id);

  if (!feed || feed.entry !== entry || !feed.seenAt || feed.seenAt < resetAt) {
    if (feed) {
      await AlertDelivery.updateMany(
        { channelId: feed._id, state: { $in: ['pending', 'sending'] } },
        {
          $set: {
            state: 'baseline',
            expiresAt: new Date(Date.now() + DONE_TTL_MS),
          },
        }
      );
    }
    try {
      const saved = await AlertFeed.findOneAndUpdate(
        filter,
        { $set: { entry, mark, stateKeys: stateIds, seenAt: now } },
        { upsert: true, returnDocument: 'after' }
      ).lean();
      return saved!._id as Types.ObjectId;
    } catch (error) {
      // Another process wrote the same first read.
      if (!isDuplicate(error)) throw error;
      return null;
    }
  }

  const channelId = feed._id as Types.ObjectId;
  const seen = feed.mark ?? 0;
  const known = feed.stateKeys ?? [];
  const newStateIds: string[] = [];
  for (const item of events) {
    const keyed = isKeyed(item);
    // A state alert may become true without a new post.
    if (keyed ? item.postId < seen : item.postId <= seen) continue;
    if (keyed && known.includes(item.alert.id)) continue;
    try {
      await AlertDelivery.create({
        channelId,
        forumUserId: 0,
        alertKey: item.alert.id,
        kind: item.alert.kind,
        topicId,
        payload: toPayload(item),
        state: 'pending',
        attempts: 0,
        expiresAt: new Date(Date.now() + PENDING_TTL_MS),
      });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
    if (keyed) newStateIds.push(item.alert.id);
  }
  await AlertFeed.updateOne(
    { _id: channelId },
    {
      $set: { seenAt: now },
      $max: { mark },
      ...(newStateIds.length
        ? {
            $push: {
              stateKeys: { $each: newStateIds, $slice: -MAX_STATE_KEYS },
            },
          }
        : {}),
    }
  );
  return channelId;
}

/**
 * Queues the one "adventure started" message of a new registration and clears
 * the debt, also when the topic cannot be read (nothing is sent then). Returns
 * when to try again while the party is still being put together.
 */
export async function queueStartNotice(
  channelId: Types.ObjectId | null,
  adv: IAlertAdventure,
  delayMs: number
): Promise<number | null> {
  const watch = adv.postWatch;
  if (!watch) return null;
  const now = Date.now();
  const created = adv.createdAt ? new Date(adv.createdAt).getTime() : 0;
  const fresh = now - created <= START_NOTICE_MAX_AGE_MS;
  if (channelId && isReadable(adv) && fresh) {
    const joined = [...adv.participants, ...(adv.watchers ?? [])].map((p) =>
      p.addedAt ? new Date(p.addedAt).getTime() : 0
    );
    const readyAt = Math.max(created, ...joined) + delayMs;
    if (now < readyAt) return readyAt;

    const { forumTopicId: topicId } = adv;
    // One post: the adventure starts now; more: it was registered later.
    const lastAuthor =
      watch.postCount > 1 ? cleanActorName(watch.lastAuthor) : '';
    try {
      await AlertDelivery.create({
        channelId,
        forumUserId: 0,
        alertKey: `t${topicId}-start-${adv._id}`,
        kind: 'adventureStarted',
        topicId,
        payload: {
          kind: 'adventureStarted',
          topicId,
          topicTitle: adv.topicTitle || `Tópico ${topicId}`,
          path: buildAlertPath(topicId, watch.slug, watch.lastPostId),
          ...(lastAuthor ? { actorName: lastAuthor } : {}),
          postId: watch.lastPostId,
          roundPostId: 0,
        },
        state: 'pending',
        attempts: 0,
        expiresAt: new Date(now + PENDING_TTL_MS),
      });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  await Adventure.updateOne(
    { _id: adv._id },
    { $unset: { startNotice: '' } },
    { timestamps: false }
  );
  return null;
}
