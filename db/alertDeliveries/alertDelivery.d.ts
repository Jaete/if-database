import type { Document, Types } from 'mongoose';
import type { PostAlertKind } from '../../lib/adventurePostRound';
import type { IAlertPayload } from '../../lib/alertText';

/** `baseline`: known, never to be sent. */
export type AlertDeliveryState =
  'pending' | 'sending' | 'sent' | 'failed' | 'baseline';

export interface IAlertDelivery extends Document {
  channelId: Types.ObjectId;
  forumUserId: number;
  alertKey: string;
  kind: PostAlertKind;
  topicId: number;
  payload: IAlertPayload;
  state: AlertDeliveryState;
  attempts: number;
  /** Grouped channels: the message it went in, kept across retries. */
  batchId?: string;
  leaseToken?: string;
  leaseUntil?: Date;
  nextAttemptAt?: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
