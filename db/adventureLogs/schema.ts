import { Schema } from 'mongoose';
import type { IAdventureLog } from './adventureLog';

// Coleção própria, só de inclusão. Sem timestamps: `at` é o carimbo.
export const AdventureLogSchema = new Schema<IAdventureLog>(
  {
    adventureId: {
      type: Schema.Types.ObjectId,
      ref: 'Adventure',
      required: true,
    },
    forumTopicId: { type: Number, required: true },
    action: {
      type: String,
      enum: [
        'create',
        'update',
        'delete',
        'reopen',
        'addParticipant',
        'removeParticipant',
        'addWatcher',
        'removeWatcher',
        'retryXp',
        'ledgerAdd',
        'ledgerEdit',
        'ledgerDelete',
        'finish',
      ],
      required: true,
    },
    via: {
      type: String,
      enum: ['app', 'embed'],
      default: 'app',
      required: true,
    },
    byUsername: String,
    byForumUserId: Number,
    at: { type: Date, required: true, default: () => new Date() },
    changes: [
      {
        _id: false,
        field: { type: String, required: true },
        before: Schema.Types.Mixed,
        after: Schema.Types.Mixed,
      },
    ],
    playerId: { type: Schema.Types.ObjectId, ref: 'Player' },
    snapshot: Schema.Types.Mixed,
  },
  { collection: 'adventurelogs' }
);

// Leitura do histórico de uma aventura, mais recente primeiro.
AdventureLogSchema.index(
  { forumTopicId: 1, at: -1 },
  { name: 'forumTopicId_at' }
);
