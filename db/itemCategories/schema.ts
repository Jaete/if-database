import { Schema } from 'mongoose';
import type { IItemCategoryDoc } from './itemCategory.d';

const ItemCategorySchema = new Schema<IItemCategoryDoc>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, index: true },
    key: { type: String, required: true, unique: true },
    topic: { type: String, required: true },
    kind: { type: String, required: true },
    banner: { type: String, default: null },
    description: { type: String, default: '' },
    properties: { type: [String], default: [] },
    defaultSlots: { type: [String], default: [] },
    twoHanded: { type: Boolean, default: false },
    columns: { type: [String], default: [] },
    // Opcional e sem default: ausente = colunas derivadas de `columns`.
    columnDefs: { type: Schema.Types.Mixed, default: undefined },
    shop: { type: String },
    notes: { type: [String], default: [] },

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

ItemCategorySchema.set('collection', 'itemcategories');
ItemCategorySchema.index({ 'source.key': 1 }, { unique: true });

export default ItemCategorySchema;
