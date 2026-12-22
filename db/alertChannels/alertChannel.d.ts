import type { Document } from 'mongoose';
import type { PostAlertKind } from '../../lib/adventurePostRound';

export type AlertChannelType = 'discord' | 'obsidian';
export type AlertChannelStatus = 'active' | 'paused';

export interface IAlertDiscord {
  userId: string;
  username: string;
}

export interface IAlertObsidian {
  deviceName: string;
  /** SHA-256 of the device token; the token itself is never stored. */
  tokenHash: string;
  lastSeenAt?: Date;
}

export interface IAlertChannel extends Document {
  forumUserId: number;
  type: AlertChannelType;
  /** Position within the per-account limit of the type. */
  slot: number;
  status: AlertChannelStatus;
  kinds: PostAlertKind[];
  mutedTopicIds: number[];
  /** By topic id: highest post id already handled. */
  marks?: Record<string, number>;
  /** By topic id: ids of `lastPlayer`/`allPosted` already handled. */
  stateKeys?: Record<string, string[]>;
  /**
   * By topic id: the membership whose earlier posts were already set aside.
   * Missing or different: the next read of the topic is only a baseline.
   */
  joined?: Record<string, string>;
  lastError?: string;
  discord?: IAlertDiscord;
  obsidian?: IAlertObsidian;
  createdAt: Date;
  updatedAt: Date;
}
