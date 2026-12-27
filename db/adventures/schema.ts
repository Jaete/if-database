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
        watchingSince: Date,
        xpAwarded: Number,
        xpStatus: { type: String, enum: ['pending', 'granted', 'failed'] },
        xpError: String,
        xpPendingSince: Date,
        xpLines: [{ _id: false, line: String, value: Number }],
        gilAwarded: Number,
        itemsAwarded: [
          {
            _id: false,
            itemId: { type: Schema.Types.ObjectId, required: true },
            name: { type: String, required: true },
            qty: { type: Number, required: true },
          },
        ],
        lootStatus: { type: String, enum: ['pending', 'granted', 'failed'] },
        lootError: String,
        lootPendingSince: Date,
      },
    ],
    watchers: [
      {
        _id: false,
        forumUserId: { type: Number, required: true },
        username: { type: String, required: true },
        addedAt: { type: Date, required: true },
        addedByForumUserId: { type: Number, required: true },
      },
    ],
    round: Number,
    startNotice: Boolean,
    postWatch: {
      type: new Schema(
        {
          lastPostId: { type: Number, required: true },
          postCount: { type: Number, required: true },
          pageSize: { type: Number, required: true },
          slug: String,
          roundPostId: { type: Number, default: null },
          postedUserIds: [Number],
          posters: [
            new Schema(
              {
                userId: { type: Number, required: true },
                name: { type: String, default: '' },
                postId: { type: Number, required: true },
              },
              { _id: false }
            ),
          ],
          lastAuthor: String,
          stamps: [
            new Schema(
              {
                postId: { type: Number, required: true },
                time: { type: String, required: true },
                date: String,
                rev: Number,
                old: [String],
              },
              { _id: false }
            ),
          ],
          readAt: { type: Date, required: true },
          problem: { type: String, enum: ['login', 'gone'] },
        },
        { _id: false }
      ),
    },
    rounds: [
      {
        _id: false,
        round: { type: Number, required: true },
        finishedAt: { type: Date, required: true },
        finishedByForumUserId: { type: Number, required: true },
        finishPostId: Number,
        receiptLabel: String,
        sources: [
          {
            _id: false,
            line: String,
            unit: { type: String, enum: ['xp', 'gil', 'item'] },
            value: Number,
            scope: { type: String, enum: ['group', 'individual'] },
            kind: { type: String, enum: ['source', 'bonus', 'entry'] },
            recipients: Schema.Types.Mixed,
            entryId: Schema.Types.ObjectId,
            forumPostId: Number,
            entryKind: { type: String, enum: ['xp', 'item'] },
          },
        ],
        participants: [
          {
            _id: false,
            playerId: { type: Schema.Types.ObjectId, required: true },
            name: String,
            className: String,
            level: Number,
            levelUnlocked: Number,
            ownerUsername: String,
            image: String,
            xp: Number,
            xpLines: [
              {
                _id: false,
                line: String,
                value: Number,
                scope: { type: String, enum: ['group', 'individual'] },
                kind: { type: String, enum: ['source', 'bonus', 'entry'] },
                entryId: Schema.Types.ObjectId,
                forumPostId: Number,
              },
            ],
            gil: Number,
            gilLines: [
              {
                _id: false,
                value: Number,
                source: { type: String, enum: ['mission', 'entry'] },
                scope: { type: String, enum: ['group', 'individual'] },
                entryId: Schema.Types.ObjectId,
                forumPostId: Number,
                reason: String,
              },
            ],
            items: [
              {
                _id: false,
                itemId: Schema.Types.ObjectId,
                name: String,
                qty: Number,
                entryId: Schema.Types.ObjectId,
                forumPostId: Number,
                icon: String,
              },
            ],
            xpStatus: { type: String, enum: ['pending', 'granted', 'failed'] },
            xpError: String,
            lootStatus: {
              type: String,
              enum: ['pending', 'granted', 'failed'],
            },
            lootError: String,
          },
        ],
      },
    ],
    ledger: [
      {
        kind: { type: String, enum: ['xp', 'item'], required: true },
        recipients: [
          {
            _id: false,
            playerId: {
              type: Schema.Types.ObjectId,
              ref: 'Player',
              required: true,
            },
            xp: Number,
            gil: Number,
            items: [
              {
                _id: false,
                itemId: { type: Schema.Types.ObjectId, required: true },
                name: { type: String, required: true },
                qty: { type: Number, required: true },
              },
            ],
          },
        ],
        reason: String,
        forumPostId: Number,
        status: {
          type: String,
          enum: ['open', 'settled'],
          default: 'open',
          required: true,
        },
        settledRound: Number,
        rev: { type: Number, default: 1, required: true },
        createdAt: { type: Date, required: true },
        createdByForumUserId: { type: Number, required: true },
        createdByUsername: { type: String, required: true },
        updatedAt: Date,
        updatedByForumUserId: Number,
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
// Alerts of a player who is in an adventure without a sheet.
AdventureSchema.index(
  { 'watchers.forumUserId': 1, status: 1 },
  { name: 'watchers_forumUserId_status' }
);
// Lookup of finished adventures (profile list).
AdventureSchema.index(
  { 'participants.playerId': 1, status: 1 },
  { name: 'participants_playerId_status' }
);
