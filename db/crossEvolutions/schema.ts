import { Schema } from 'mongoose';
import type ICrossEvolutionDoc from './crossEvolution.d';

const CrossEvolutionSchema = new Schema<ICrossEvolutionDoc>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    plural: String,
    epithet: String,
    image: String,
    history: String,
    facts: [{ _id: false, label: String, value: String }],
    traits: [{ _id: false, name: String, description: String }],
    // "FOR+1, INT+1", same notation as the races.
    abilityBonusOverride: String,
    unarmedDice: String,
    // Who is offered it. Never leaves the server (lib/crossEvolution.ts).
    trigger: { origin: String, sex: { type: String, enum: ['F', 'M'] } },
  },
  { collection: 'crossevolutions', timestamps: true }
);

export default CrossEvolutionSchema;
