import { Schema } from 'mongoose';
import { DICE_STYLES } from '../../lib/diceGame/rules';
import { TAVERN_CITIES } from '../../lib/tavern/cities';
import { TAVERN_GAMES } from '../../lib/tavernGames';
import type ITavernNpc from './tavernNpc';

const gil = { type: Number, required: true, min: 0 } as const;

const TavernNpcSchema = new Schema<ITavernNpc>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    personality: { type: String, required: true },
    portrait: { type: String },
    city: {
      type: String,
      required: true,
      enum: TAVERN_CITIES.map((city) => city.slug),
    },
    games: [
      {
        type: String,
        required: true,
        enum: TAVERN_GAMES.map((game) => game.slug),
      },
    ],
    strength: { type: Number, required: true, min: 1, max: 5 },
    styleLabel: { type: String, required: true },
    diceStyle: { type: String, enum: DICE_STYLES },
    minBet: { ...gil, min: 1 },
    maxBet: {
      ...gil,
      validate: {
        // Runs on document validation, where `this` is the NPC itself.
        validator(value: number) {
          return value >= (this as unknown as ITavernNpc).minBet;
        },
        message: 'maxBet must not be lower than minBet',
      },
    },
    baseGil: gil,
    cooldownHours: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
    gil,
    reserved: { ...gil, default: 0 },
    brokeUntil: { type: Date, default: null },
  },
  { timestamps: true, collection: 'tavernNpcs' }
);

TavernNpcSchema.index({ city: 1, active: 1 });

export default TavernNpcSchema;
