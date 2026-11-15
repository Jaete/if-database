import { Schema } from 'mongoose';
import type { IItemDoc } from './item.d';

const { Mixed } = Schema.Types;

/**
 * Objetos aninhados são `Mixed` de propósito: a reimportação compara o que está
 * gravado com o que o fórum diz, e subdocumentos tipados injetariam `_id` e
 * defaults que fariam toda comparação dar diferença.
 */
const ItemSchema = new Schema<IItemDoc>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    kind: { type: String, required: true, index: true },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'ItemCategory',
      required: true,
      index: true,
    },
    categoryKey: { type: String, required: true },
    categoryName: { type: String, required: true },
    shop: { type: String, required: true },

    tier: { type: String, default: null },
    tierRaw: { type: Number, default: null },
    enhancementBonus: { type: Number, default: null },

    price: { type: Number, default: null },
    availability: { type: Number, default: null },
    description: { type: String, default: null },
    icon: { type: String, default: null },

    slots: { type: [String], default: [] },
    twoHanded: { type: Boolean, default: false },
    properties: { type: [String], default: [] },

    weapon: { type: Mixed, default: null },
    armor: { type: Mixed, default: null },
    target: { type: String, default: null },
    extra: { type: Mixed, default: {} },
    packSize: { type: Number, default: null },

    effectText: { type: String, default: null },
    effects: { type: Mixed, default: [] },
    notes: { type: [String], default: [] },
    contents: { type: Mixed, default: null },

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
    offShop: { type: Boolean, default: false, index: true },
    flags: { type: [String], default: [] },
    warnings: { type: Mixed, default: [] },
  },
  // `extra: {}` precisa ser gravado: sem isso o Mongoose o descarta e a
  // reimportação veria diferença em todo item sem coluna extra.
  { timestamps: true, minimize: false }
);

ItemSchema.index({ 'source.key': 1 }, { unique: true });

export default ItemSchema;
