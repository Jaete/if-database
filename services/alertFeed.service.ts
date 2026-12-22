/**
 * Ledger of the shared channel: it gets every alert of an active adventure,
 * whether or not anybody subscribed. Only what appears after the first read of
 * a topic is announced, so nothing old ever floods it.
 */
import type { Types } from 'mongoose';
import AlertDelivery from '../db/alertDeliveries/alertDeliveries';
import AlertFeed from '../db/alertFeeds/alertFeeds';
import type {
  IAdventureAlert,
  IAlertAdventure,
} from './adventureAlerts.service';
import {
  DONE_TTL_MS,
  isReadable,
  isStateKind,
  MAX_STATE_KEYS,
  PENDING_TTL_MS,
  toPayload,
} from './alertChannels.service';

/** A dispatcher silent for longer than this starts every topic over. */
export const FEED_GAP_MS = 30 * 60_000;
export const HEARTBEAT_MS = 5 * 60_000;
/** A message that could not leave in this time is no longer news. */
export const FEED_MAX_AGE_MS = 30 * 60_000;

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
  const stateIds = events
    .filter((a) => isStateKind(a.alert.kind))
    .map((a) => a.alert.id);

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
    const state = isStateKind(item.alert.kind);
    // A state alert may become true without a new post.
    if (state ? item.postId < seen : item.postId <= seen) continue;
    if (state && known.includes(item.alert.id)) continue;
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
    if (state) newStateIds.push(item.alert.id);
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
