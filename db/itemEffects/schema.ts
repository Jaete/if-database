import { Schema } from 'mongoose';
import type { IItemEffectDef } from './itemEffect.d';

const ItemEffectSchema = new Schema<IItemEffectDef>(
  {
    key: { type: String, required: true, unique: true },
    scope: { type: String, required: true, index: true },
    section: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    mechanics: { type: Schema.Types.Mixed, default: [] },
    subEntryOf: { type: String, default: null },

    source: {
      type: new Schema(
        {
          source: { type: String, enum: ['forum', 'app'], required: true },
          topic: { type: String, required: true },
          post: { type: Number, default: null },
          key: { type: String, required: true },
        },
        { _id: false }
      ),
      required: true,
    },
    curatedFields: { type: [String], default: [] },
    offShop: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ItemEffectSchema.set('collection', 'itemeffects');
ItemEffectSchema.index({ 'source.key': 1 }, { unique: true });

export default ItemEffectSchema;
