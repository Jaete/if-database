import { Schema } from 'mongoose';
import type { IAlertFeed } from './alertFeed';

export const AlertFeedSchema = new Schema<IAlertFeed>(
  {
    name: { type: String, required: true },
    topicId: { type: Number, required: true },
    entry: String,
    mark: Number,
    stateKeys: [String],
    seenAt: Date,
    aliveAt: Date,
    resetAt: Date,
  },
  { collection: 'alertFeeds' }
);

AlertFeedSchema.index({ name: 1, topicId: 1 }, { unique: true });
