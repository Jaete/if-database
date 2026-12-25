import { Schema } from 'mongoose';
import type { ICreationRoll, IHpRoll, IPlayerEvent } from './playerProgress';

// Coleções próprias, e não um array dentro da ficha: o histórico cresce sem
// limite e o documento do jogador é lido inteiro a cada abertura da ficha.

export const PlayerEventSchema = new Schema<IPlayerEvent>(
  {
    playerId: {
      type: Schema.Types.ObjectId,
      ref: 'Player',
      required: true,
      index: true,
    },
    kind: {
      type: String,
      enum: [
        'grant',
        'correction',
        'seal',
        'reopen',
        'edit',
        'create',
        'submit',
        'approve',
        'return',
        'loot',
        'purchase',
      ],
      required: true,
    },
    amount: { type: Number },
    reason: { type: String, required: true },
    lines: [{ _id: false, line: String, value: Number }],
    items: [
      {
        _id: false,
        itemId: { type: Schema.Types.ObjectId, required: true },
        name: { type: String, required: true },
        qty: { type: Number, required: true },
        // Shop purchase only: packs bought and price of one pack.
        packs: { type: Number },
        price: { type: Number },
      },
    ],
    gil: { type: Number },
    requestId: { type: String },
    total: { type: Number },
    gilBefore: { type: Number },
    gilAfter: { type: Number },
    location: { type: String },
    reversalOf: { type: Schema.Types.ObjectId },
    level: { type: Number },
    earnedAfter: { type: Number },
    adventureId: { type: Schema.Types.ObjectId },
    byUsername: { type: String, required: true },
    byForumUserId: { type: Number, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { collection: 'playerevents' }
);
PlayerEventSchema.index({ playerId: 1, at: -1 });
// Lookup of an adventure's grant when its xp retry decides whether it happened.
PlayerEventSchema.index(
  { playerId: 1, adventureId: 1 },
  { partialFilterExpression: { adventureId: { $exists: true } } }
);

// One purchase per request: a retry (or a double click) never charges twice.
export const PURCHASE_INDEX = {
  keys: { playerId: 1, requestId: 1 } as const,
  options: {
    unique: true,
    partialFilterExpression: { requestId: { $exists: true } },
  },
};
PlayerEventSchema.index(PURCHASE_INDEX.keys, PURCHASE_INDEX.options);

export const HpRollSchema = new Schema<IHpRoll>(
  {
    rollId: { type: String, required: true, unique: true },
    playerId: {
      type: Schema.Types.ObjectId,
      ref: 'Player',
      required: true,
    },
    level: { type: Number, required: true },
    die: { type: Number, required: true },
    result: { type: Number, required: true },
    byUsername: { type: String, required: true },
    byForumUserId: { type: Number, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { collection: 'hprolls' }
);
// Uma rolagem por nível: é o que impede um segundo sorteio, mesmo com duas
// requisições simultâneas.
HpRollSchema.index({ playerId: 1, level: 1 }, { unique: true });

export const CreationRollSchema = new Schema<ICreationRoll>(
  {
    rollId: { type: String, required: true, unique: true },
    playerId: {
      type: Schema.Types.ObjectId,
      ref: 'Player',
      required: true,
    },
    kind: {
      type: String,
      enum: ['attributes', 'gil', 'origin'],
      required: true,
    },
    sex: String,
    outcome: String,
    classSlug: String,
    sets: [[Number]],
    sums: [Number],
    formula: String,
    byUsername: { type: String, required: true },
    byForumUserId: { type: Number, required: true },
    at: { type: Date, required: true, default: () => new Date() },
  },
  { collection: 'creationrolls' }
);
// Uma rolagem de atributos por ficha, e uma de gil POR CLASSE (sem `classSlug`
// nos atributos): é o que impede rolar de novo, mesmo com duas requisições
// simultâneas.
CreationRollSchema.index(
  { playerId: 1, kind: 1, classSlug: 1 },
  { unique: true }
);
