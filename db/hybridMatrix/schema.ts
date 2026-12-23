import { Schema } from 'mongoose';
import type { IHybridRow } from './hybridRow.d';

export const HybridRowSchema = new Schema<IHybridRow>(
  {
    id: { type: String, required: true, unique: true },
    race: { type: String, required: true },
    subrace: { type: String },
    trait: { type: String, required: true },
    cls: { type: String, required: true, enum: ['C', 'S', 'R', 'A'] },
    strong: {
      type: String,
      required: true,
      enum: [
        'yes',
        'no',
        'conditional',
        'limitation',
        'structural',
        'pending',
        'unique',
      ],
    },
    onlySubraces: { type: [String], default: undefined },
    requires: { type: [Schema.Types.Mixed], default: undefined },
    flags: { type: [String], default: undefined },
    speed: { type: Schema.Types.Mixed },
    optionSpeed: { type: Schema.Types.Mixed },
    baseWalk: { type: Number },
    grants: { type: String },
  },
  { collection: 'hybridmatrix', versionKey: false }
);

HybridRowSchema.index({ race: 1, subrace: 1, trait: 1 }, { unique: true });
