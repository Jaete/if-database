import { Schema } from 'mongoose';
import type { IAlertChannel } from './alertChannel';

export const ALERT_KINDS = [
  'lastPlayer',
  'allPosted',
  'playerPosted',
  'narratorPosted',
] as const;

export const AlertChannelSchema = new Schema<IAlertChannel>(
  {
    forumUserId: { type: Number, required: true },
    type: { type: String, enum: ['discord', 'obsidian'], required: true },
    slot: { type: Number, required: true },
    status: {
      type: String,
      enum: ['active', 'paused'],
      default: 'active',
      required: true,
    },
    kinds: {
      type: [{ type: String, enum: ALERT_KINDS }],
      default: () => [...ALERT_KINDS],
    },
    mutedTopicIds: [Number],
    marks: { type: Map, of: Number },
    stateKeys: { type: Map, of: [String] },
    joined: { type: Map, of: String },
    lastError: String,
    discord: {
      type: new Schema(
        {
          userId: { type: String, required: true },
          username: { type: String, required: true },
        },
        { _id: false }
      ),
    },
    obsidian: {
      type: new Schema(
        {
          deviceName: { type: String, required: true },
          tokenHash: { type: String, required: true },
          lastSeenAt: Date,
        },
        { _id: false }
      ),
    },
  },
  { timestamps: true, collection: 'alertChannels' }
);

// Enforces the per-account limits (one discord, three obsidian) under races.
AlertChannelSchema.index(
  { forumUserId: 1, type: 1, slot: 1 },
  { unique: true }
);
AlertChannelSchema.index(
  { 'obsidian.tokenHash': 1 },
  {
    unique: true,
    partialFilterExpression: { 'obsidian.tokenHash': { $exists: true } },
  }
);
