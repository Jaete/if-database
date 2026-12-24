import { Schema } from 'mongoose';
import type IClassDraft from './classDraft.d';

/**
 * Class drafts live apart from `classes`: the database is the production one
 * and the deployed site cannot hide a draft.
 */
const ClassDraftSchema = new Schema<IClassDraft>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    sourceHash: { type: String, required: true },
    overlayHash: { type: String, required: true },
    // Mixed while the kit format is being validated by the pilot.
    kit: { type: Schema.Types.Mixed, required: true },
    pendings: [{ _id: false, target: String, text: String }],
    review: [{ _id: false, target: String, excerpt: String }],
    history: [
      {
        _id: false,
        version: Number,
        at: Date,
        docVersion: String,
        sourceHash: String,
        overlayHash: String,
        changed: [String],
      },
    ],
  },
  // `minimize` would drop empty objects from the Mixed kit.
  { timestamps: true, minimize: false }
);

ClassDraftSchema.set('collection', 'classdrafts');

export default ClassDraftSchema;
