import { Schema } from 'mongoose';
import type { IItemShopDoc } from './itemShop.d';

const ItemShopSchema = new Schema<IItemShopDoc>(
  {
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    label: { type: String, required: true },
    order: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

ItemShopSchema.set('collection', 'itemshops');

export default ItemShopSchema;
