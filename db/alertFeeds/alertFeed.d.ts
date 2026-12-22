import type { Document } from 'mongoose';

/**
 * What a shared channel already announced of one adventure topic. The document
 * of `topicId` 0 is the heartbeat of the dispatcher that feeds the channel.
 */
export interface IAlertFeed extends Document {
  name: string;
  topicId: number;
  /** Finishes of the adventure when last read: a reopen starts over. */
  entry?: string;
  /** Highest post id already read. */
  mark?: number;
  /** Ids of `lastPlayer`/`allPosted` already handled. */
  stateKeys: string[];
  seenAt?: Date;
  /** Heartbeat only. */
  aliveAt?: Date;
  /** Heartbeat only: topics not seen since then start over. */
  resetAt?: Date;
}
