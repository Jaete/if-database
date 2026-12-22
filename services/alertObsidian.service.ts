/** What the Obsidian streams read besides `alertChannels.service`. */
import type { Types } from 'mongoose';
import AlertChannel from '../db/alertChannels/alertChannels';
import AlertDelivery from '../db/alertDeliveries/alertDeliveries';
import type { AlertChannelStatus } from '../db/alertChannels/alertChannel';
import { alertText } from '../lib/alertText';

export const STREAM_BATCH = 50;

export interface IObsidianAlert {
  /** Delivery id, what the plugin acknowledges. */
  id: string;
  /** Same alert on every device of the account: used against duplicates. */
  key: string;
  topicId: number;
  topicTitle: string;
  text: string;
  /** Absolute forum link; absent when FORUM_ORIGIN is not set. */
  url?: string;
  createdAt: string;
}

/** Null when the device was removed. */
export async function getDeviceStatus(
  channelId: Types.ObjectId,
  tokenHash: string
): Promise<AlertChannelStatus | null> {
  const found = await AlertChannel.findOne({
    _id: channelId,
    'obsidian.tokenHash': tokenHash,
  })
    .select('status')
    .lean();
  return found?.status ?? null;
}

/**
 * Oldest first. Includes 'sending': the dispatcher wakes the stream while it
 * still holds the lease.
 */
export async function listDeviceAlerts(
  channelId: Types.ObjectId,
  exclude: string[],
  limit = STREAM_BATCH
): Promise<IObsidianAlert[]> {
  const docs = await AlertDelivery.find({
    channelId,
    state: { $in: ['pending', 'sending'] },
    expiresAt: { $gt: new Date() },
    _id: { $nin: exclude },
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();
  const forum = process.env.FORUM_ORIGIN?.replace(/\/+$/, '');
  return docs.map((d) => ({
    id: String(d._id),
    key: d.alertKey,
    topicId: d.topicId,
    topicTitle: d.payload.topicTitle,
    text: alertText([d.payload]),
    ...(forum ? { url: `${forum}${d.payload.path}` } : {}),
    createdAt: d.createdAt.toISOString(),
  }));
}
