/** External alert channels: subscription, preferences, pairing and inbox. */
import { createHash, randomBytes } from 'node:crypto';
import type { Types } from 'mongoose';
import AlertChannel from '../db/alertChannels/alertChannels';
import AlertDelivery from '../db/alertDeliveries/alertDeliveries';
import AlertFeed from '../db/alertFeeds/alertFeeds';
import AlertPairing from '../db/alertPairings/alertPairings';
import { ALERT_KINDS } from '../db/alertChannels/schema';
import type {
  AlertChannelType,
  IAlertChannel,
  IAlertDiscord,
} from '../db/alertChannels/alertChannel';
import type { AlertEventKind, IAlertPayload } from '../lib/alertText';
import type { IAlertChannelTarget } from '../lib/alertChannels/types';
import {
  buildAdventureAlerts,
  findActiveAdventuresFor,
  loadAlertSheets,
  type IAdventureAlert,
  type IAlertAdventure,
  type IAlertSheet,
} from './adventureAlerts.service';

export const CHANNEL_LIMITS: Record<AlertChannelType, number> = {
  discord: 1,
  obsidian: 3,
};
export const PAIRING_TTL_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
export const DONE_TTL_MS = 120 * DAY;
export const PENDING_TTL_MS = 14 * DAY;
/** State keys remembered per topic (at most two are alive per round). */
export const MAX_STATE_KEYS = 20;

export class AlertChannelError extends Error {
  constructor(public code: 'limit' | 'not-found') {
    super(code);
  }
}

const isDuplicate = (error: unknown) =>
  (error as { code?: number })?.code === 11000;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

export const isStateKind = (kind: AlertEventKind) =>
  kind === 'lastPlayer' || kind === 'allPosted';

/**
 * Remembered by key, not only by post mark: a state may become true without a
 * new post, and a repost comes under an id already marked.
 */
export const isKeyed = (item: IAdventureAlert) =>
  isStateKind(item.alert.kind) || !!item.reposted;

let indexes: Promise<unknown> | null = null;

export function ensureAlertIndexes(): Promise<unknown> {
  indexes ??= Promise.all([
    AlertChannel.createIndexes(),
    AlertDelivery.createIndexes(),
    AlertPairing.createIndexes(),
    AlertFeed.createIndexes(),
  ]).catch((error: unknown) => {
    indexes = null;
    throw error;
  });
  return indexes;
}

export const toPayload = (item: IAdventureAlert): IAlertPayload => ({
  kind: item.alert.kind,
  topicId: item.alert.topicId,
  topicTitle: item.alert.topicTitle,
  path: item.alert.path,
  ...(item.alert.actorName !== undefined
    ? { actorName: item.alert.actorName }
    : {}),
  postId: item.postId,
  roundPostId: item.roundPostId,
  narratorName: item.narratorName,
  ...(isStateKind(item.alert.kind) ? { playerNames: item.playerNames } : {}),
});

/** Records that a channel handled alerts of a topic up to `postId`. */
export async function advanceMarks(
  channelId: Types.ObjectId,
  topicId: number,
  postId: number,
  stateKeys: string[]
): Promise<void> {
  await AlertChannel.updateOne(
    { _id: channelId },
    {
      $max: { [`marks.${topicId}`]: postId },
      ...(stateKeys.length
        ? {
            $push: {
              [`stateKeys.${topicId}`]: {
                $each: stateKeys,
                $slice: -MAX_STATE_KEYS,
              },
            },
          }
        : {}),
    }
  );
}

/** Whether the topic was read well enough to tell old posts from new ones. */
export const isReadable = (adv: IAlertAdventure) =>
  !!adv.postWatch && !adv.postWatch.problem && adv.postWatch.lastPostId > 0;

/**
 * Changes when the person (re)enters: added again, or the adventure finished
 * and was reopened. The narrator has no entry date.
 */
export function entryKey(
  adv: IAlertAdventure,
  forumUserId: number,
  sheets: Map<string, IAlertSheet>
): string {
  const added = [
    ...adv.participants
      .filter(
        (p) => sheets.get(String(p.playerId))?.ownerForumUserId === forumUserId
      )
      .map((p) => p.watchingSince ?? p.addedAt),
    ...(adv.watchers ?? [])
      .filter((w) => w.forumUserId === forumUserId)
      .map((w) => w.addedAt),
  ].map((d) => (d ? new Date(d).getTime() : 0));
  return `${adv.rounds?.length ?? 0}:${added.length ? Math.min(...added) : 0}`;
}

/**
 * Sets aside everything the topic holds now for the channel, so it only gets
 * what comes after. `mine` are the alerts derived for its account.
 */
export async function joinTopic(
  channel: IAlertChannelTarget,
  adv: IAlertAdventure,
  mine: IAdventureAlert[],
  key: string
): Promise<void> {
  const expiresAt = new Date(Date.now() + DONE_TTL_MS);
  const topicId = adv.forumTopicId;
  await AlertDelivery.updateMany(
    {
      channelId: channel._id,
      topicId,
      state: { $in: ['pending', 'sending'] },
    },
    { $set: { state: 'baseline', expiresAt } }
  );
  for (const item of mine) {
    await AlertDelivery.updateOne(
      { channelId: channel._id, alertKey: item.alert.id },
      {
        $setOnInsert: {
          forumUserId: channel.forumUserId,
          kind: item.alert.kind,
          topicId,
          payload: toPayload(item),
          state: 'baseline',
          attempts: 0,
          expiresAt,
        },
      },
      { upsert: true }
    );
  }
  await advanceMarks(
    channel._id,
    topicId,
    adv.postWatch!.lastPostId,
    mine.filter(isKeyed).map((a) => a.alert.id)
  );
  await AlertChannel.updateOne(
    { _id: channel._id },
    { $set: { [`joined.${topicId}`]: key } }
  );
}

/**
 * Used on subscribe and resume: discards what was pending and sets aside what
 * the adventures hold now. One not read yet is set aside on its first read.
 */
export async function baselineChannel(
  channel: IAlertChannelTarget
): Promise<void> {
  const expiresAt = new Date(Date.now() + DONE_TTL_MS);
  await AlertDelivery.updateMany(
    { channelId: channel._id, state: { $in: ['pending', 'sending'] } },
    { $set: { state: 'baseline', expiresAt } }
  );
  await AlertChannel.updateOne({ _id: channel._id }, { $unset: { joined: 1 } });
  const advs = (await findActiveAdventuresFor(channel.forumUserId)).filter(
    isReadable
  );
  if (!advs.length) return;
  const sheets = await loadAlertSheets(advs);
  for (const adv of advs) {
    await joinTopic(
      channel,
      adv,
      buildAdventureAlerts(adv, sheets).filter(
        (a) => a.forUserId === channel.forumUserId
      ),
      entryKey(adv, channel.forumUserId, sheets)
    );
  }
}

async function insertChannel(
  forumUserId: number,
  type: AlertChannelType,
  data: Partial<Pick<IAlertChannel, 'discord' | 'obsidian'>>
): Promise<IAlertChannelTarget> {
  await ensureAlertIndexes();
  for (let slot = 0; slot < CHANNEL_LIMITS[type]; slot += 1) {
    try {
      // Born paused: nothing may be sent before the baseline is written.
      const doc = await AlertChannel.create({
        forumUserId,
        type,
        slot,
        status: 'paused',
        ...data,
      });
      try {
        await baselineChannel(doc.toObject() as IAlertChannelTarget);
      } catch (error) {
        await removeChannel(forumUserId, String(doc._id));
        throw error;
      }
      await AlertChannel.updateOne({ _id: doc._id }, { status: 'active' });
      return (await AlertChannel.findById(
        doc._id
      ).lean()) as unknown as IAlertChannelTarget;
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  throw new AlertChannelError('limit');
}

/** Throws `AlertChannelError('limit')` when the account already has one. */
export function createDiscordChannel(
  forumUserId: number,
  discord: IAlertDiscord
): Promise<IAlertChannelTarget> {
  return insertChannel(forumUserId, 'discord', { discord });
}

/** The token is returned only here; up to three devices per account. */
export async function createObsidianChannel(
  forumUserId: number,
  deviceName: string
): Promise<{ channel: IAlertChannelTarget; token: string }> {
  const token = randomBytes(32).toString('base64url');
  const channel = await insertChannel(forumUserId, 'obsidian', {
    obsidian: {
      deviceName: deviceName.trim().slice(0, 60) || 'Obsidian',
      tokenHash: sha256(token),
    },
  });
  return { channel, token };
}

/** Authenticates a device and records that it was seen. */
export async function findObsidianChannel(
  token: string
): Promise<IAlertChannelTarget | null> {
  return AlertChannel.findOneAndUpdate(
    { 'obsidian.tokenHash': sha256(token) },
    { $set: { 'obsidian.lastSeenAt': new Date() } },
    { returnDocument: 'after' }
  ).lean() as unknown as Promise<IAlertChannelTarget | null>;
}

export function listChannels(
  forumUserId: number
): Promise<IAlertChannelTarget[]> {
  return AlertChannel.find({ forumUserId })
    .select('-obsidian.tokenHash')
    .lean() as unknown as Promise<IAlertChannelTarget[]>;
}

/** Throws `AlertChannelError('not-found')`, also for someone else's channel. */
export async function ownChannel(
  forumUserId: number,
  channelId: string
): Promise<IAlertChannelTarget> {
  const channel = /^[a-f0-9]{24}$/i.test(channelId)
    ? await AlertChannel.findOne({ _id: channelId, forumUserId }).lean()
    : null;
  if (!channel) throw new AlertChannelError('not-found');
  return channel as unknown as IAlertChannelTarget;
}

/**
 * Links Discord, or swaps the account of the existing channel keeping its
 * preferences. Either way the channel ends active.
 */
export async function connectDiscordChannel(
  forumUserId: number,
  discord: IAlertDiscord
): Promise<IAlertChannelTarget> {
  const existing = await AlertChannel.findOne({
    forumUserId,
    type: 'discord',
  }).lean();
  if (!existing) return createDiscordChannel(forumUserId, discord);
  const id = String(existing._id);
  await AlertChannel.updateOne(
    { _id: existing._id },
    { $set: { discord }, $unset: { lastError: 1 } }
  );
  await resumeChannel(forumUserId, id);
  return ownChannel(forumUserId, id);
}

export async function pauseChannel(
  forumUserId: number,
  channelId: string
): Promise<void> {
  const channel = await ownChannel(forumUserId, channelId);
  await AlertChannel.updateOne({ _id: channel._id }, { status: 'paused' });
}

/** Only alerts from now on are sent. */
export async function resumeChannel(
  forumUserId: number,
  channelId: string
): Promise<void> {
  const channel = await ownChannel(forumUserId, channelId);
  if (channel.status === 'active') return;
  await baselineChannel(channel);
  await AlertChannel.updateOne(
    { _id: channel._id },
    { $set: { status: 'active' }, $unset: { lastError: 1 } }
  );
}

export async function removeChannel(
  forumUserId: number,
  channelId: string
): Promise<void> {
  const channel = await ownChannel(forumUserId, channelId);
  await AlertChannel.deleteOne({ _id: channel._id });
  await AlertDelivery.deleteMany({ channelId: channel._id });
}

export async function updateChannelPreferences(
  forumUserId: number,
  channelId: string,
  prefs: { kinds?: string[]; mutedTopicIds?: number[] }
): Promise<void> {
  const channel = await ownChannel(forumUserId, channelId);
  const $set: Record<string, unknown> = {};
  if (prefs.kinds) {
    $set.kinds = ALERT_KINDS.filter((k) => prefs.kinds!.includes(k));
  }
  if (prefs.mutedTopicIds) {
    $set.mutedTopicIds = [...new Set(prefs.mutedTopicIds)]
      .filter((id) => Number.isSafeInteger(id) && id > 0)
      .slice(0, 200);
  }
  await AlertChannel.updateOne({ _id: channel._id }, { $set });
}

// ── Pairing ──────────────────────────────────────────────

// Crockford base32: no I, L, O or U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const normalizeCode = (code: string) =>
  code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

/** One live code per account; 80 bits, only its hash is stored. */
export async function createPairing(
  forumUserId: number
): Promise<{ code: string; expiresAt: Date }> {
  await ensureAlertIndexes();
  const raw = [...randomBytes(16)].map((b) => ALPHABET[b % 32]).join('');
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
  await AlertPairing.deleteMany({ forumUserId });
  await AlertPairing.create({ codeHash: sha256(raw), forumUserId, expiresAt });
  return { code: raw.match(/.{4}/g)!.join('-'), expiresAt };
}

/** Invalidates the account's code, if any. */
export async function cancelPairing(forumUserId: number): Promise<void> {
  await AlertPairing.deleteMany({ forumUserId });
}

/** Returns the account of a valid code, which stops working; else null. */
export async function consumePairing(code: string): Promise<number | null> {
  const found = await AlertPairing.findOneAndDelete({
    codeHash: sha256(normalizeCode(code)),
    expiresAt: { $gt: new Date() },
  }).lean();
  return found?.forumUserId ?? null;
}

// ── Inbox of deferred deliveries (pull clients) ──────────

export async function listPendingDeliveries(
  channelId: Types.ObjectId
): Promise<{ id: string; payload: IAlertPayload }[]> {
  const docs = await AlertDelivery.find({ channelId, state: 'pending' })
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();
  return docs.map((d) => ({ id: String(d._id), payload: d.payload }));
}

export async function ackDeliveries(
  channelId: Types.ObjectId,
  ids: string[]
): Promise<void> {
  await AlertDelivery.updateMany(
    {
      channelId,
      _id: { $in: ids.filter((id) => /^[a-f0-9]{24}$/i.test(id)) },
      state: { $in: ['pending', 'sending'] },
    },
    { $set: { state: 'sent', expiresAt: new Date(Date.now() + DONE_TTL_MS) } }
  );
}
