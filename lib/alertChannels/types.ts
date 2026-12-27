import type { Types } from 'mongoose';
import type { IAlertChannel } from '../../db/alertChannels/alertChannel';
import type { AlertChannelType } from '../../db/alertChannels/alertChannel';
import type { IAlertPayload } from '../alertText';

/** A channel as the dispatcher hands it to an adapter (lean document). */
export type IAlertChannelTarget = IAlertChannel & { _id: Types.ObjectId };

export interface IAlertMessage {
  topicId: number;
  topicTitle: string;
  /** Forum-relative link to the newest post of the group. */
  path: string;
  /** Ready pt-BR text (already grouped and sanitised). */
  text: string;
  items: IAlertPayload[];
  /** Same deliveries, same key (24 hex chars). */
  dedupeKey: string;
}

/** One message for everybody an event of an adventure concerns. */
export interface IAlertBroadcast {
  topicId: number;
  topicTitle: string;
  path: string;
  /** Who posted, plain text, see `alertSummary`. */
  sentence: string;
  /** Provider ids to notify, each once. */
  mentions: string[];
  /**
   * The round's state now. `userId`: the one it is about, to be notified of
   * it; `name`: who is missing, for when they are not.
   */
  state?: { kind: 'lastPlayer' | 'allPosted'; userId?: string; name?: string };
  /**
   * The adventure was just registered; `lastAuthor` only when the topic
   * already had several posts.
   */
  started?: { lastAuthor?: string };
  /** Same batch, same key (24 hex chars; fits a Discord nonce). */
  dedupeKey: string;
}

export type AlertSendResult =
  | 'sent'
  /** Try again no sooner than `afterMs`; 4 attempts in total. */
  | { retry: true; afterMs?: number; code?: string }
  /** Keep it pending (e.g. the client will fetch it later). */
  | 'deferred';

interface ISendOptions {
  signal: AbortSignal;
}

/**
 * Both calls must settle within 10 s (`signal` aborts then). A throw counts as
 * a retry; only the error's `code` or name is logged.
 */
export type IAlertAdapter =
  | {
      type: AlertChannelType;
      /** One message per subscriber. */
      send(
        channel: IAlertChannelTarget,
        message: IAlertMessage,
        options: ISendOptions
      ): Promise<AlertSendResult>;
      broadcast?: never;
    }
  | {
      type: AlertChannelType;
      /** One message for all the subscribers concerned. */
      broadcast(
        message: IAlertBroadcast,
        options: ISendOptions
      ): Promise<AlertSendResult>;
      send?: never;
    };
