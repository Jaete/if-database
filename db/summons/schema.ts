import { Schema } from 'mongoose';
import type { ISummon } from './summon';

// The shape is enforced by `lib/summon/validate.ts`, the only door for writes:
// the nested parts are stored as they come out of it.
const SummonSchema = new Schema<ISummon>(
  {
    slug: { type: String, required: true, unique: true, immutable: true },
    name: { type: String, required: true },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    title: String,
    family: String,
    nature: String,
    element: String,
    role: String,
    icon: String,
    summary: String,
    description: String,
    origin: Schema.Types.Mixed,
    summoning: Schema.Types.Mixed,
    forms: [Schema.Types.Mixed],
    powers: [Schema.Types.Mixed],
    levels: [Schema.Types.Mixed],
    // Without `default: undefined` a new document would store empty lists.
    categories: { type: [String], default: undefined },
    habitat: String,
    diet: Schema.Types.Mixed,
    drops: { type: [Schema.Types.Mixed], default: undefined },
    products: { type: [Schema.Types.Mixed], default: undefined },
    overrides: Schema.Types.Mixed,
  },
  // `minimize` would drop the empty groups (`sheet: {}`) of a draft.
  { timestamps: true, versionKey: false, minimize: false }
);

SummonSchema.set('collection', 'summons');

export default SummonSchema;
