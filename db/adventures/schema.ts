import { Schema } from 'mongoose';
import type { IAdventure } from './adventure';

export const AdventureSchema = new Schema<IAdventure>(
  {
    forumTopicId: { type: Number, required: true, unique: true },
    topicTitle: String,
    narratorForumUserId: { type: Number, required: true, index: true },
    narratorUsername: { type: String, required: true },
    status: {
      type: String,
      enum: ['active', 'finished'],
      default: 'active',
      required: true,
    },
    finishedAt: Date,
    finishedByForumUserId: Number,
    participants: [
      {
        _id: false,
        playerId: {
          type: Schema.Types.ObjectId,
          ref: 'Player',
          required: true,
        },
        addedAt: { type: Date, required: true },
        addedByForumUserId: { type: Number, required: true },
        xpAwarded: Number,
        xpStatus: { type: String, enum: ['pending', 'granted', 'failed'] },
        xpError: String,
        xpPendingSince: Date,
      },
    ],
  },
  { timestamps: true, collection: 'adventures' }
);

// A sheet is in at most ONE active adventure, enforced by the database. A
// unique multikey index holds across documents; repeats inside one document
// are blocked by the `$ne` filter of the add.
AdventureSchema.index(
  { 'participants.playerId': 1 },
  {
    unique: true,
    // `$exists` keeps adventures with no participants out of the index: an
    // empty array is indexed as null, and two of those would collide.
    partialFilterExpression: {
      status: 'active',
      'participants.playerId': { $exists: true },
    },
    name: 'participants_playerId_active_unique',
  }
);
// Lookup of finished adventures (profile list).
AdventureSchema.index(
  { 'participants.playerId': 1, status: 1 },
  { name: 'participants_playerId_status' }
);
