import { Schema } from 'mongoose';
import type { IAlertDelivery } from './alertDelivery';

export const AlertDeliverySchema = new Schema<IAlertDelivery>(
  {
    channelId: {
      type: Schema.Types.ObjectId,
      ref: 'AlertChannel',
      required: true,
    },
    forumUserId: { type: Number, required: true },
    alertKey: { type: String, required: true },
    kind: { type: String, required: true },
    topicId: { type: Number, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    state: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed', 'baseline'],
      required: true,
    },
    attempts: { type: Number, default: 0, required: true },
    batchId: String,
    leaseToken: String,
    leaseUntil: Date,
    nextAttemptAt: Date,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'alertDeliveries' }
);

// The guarantee against sending the same alert twice.
AlertDeliverySchema.index({ channelId: 1, alertKey: 1 }, { unique: true });
AlertDeliverySchema.index({ topicId: 1, state: 1 });
AlertDeliverySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
