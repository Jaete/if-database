import { Schema } from 'mongoose';
import type { IItemTopicLinkDoc } from './itemTopicLink.d';

const ItemTopicLinkSchema = new Schema<IItemTopicLinkDoc>(
  {
    shop: { type: String, required: true, unique: true },
    slug: { type: String, required: true },
  },
  { timestamps: true }
);

ItemTopicLinkSchema.set('collection', 'itemtopiclinks');

export default ItemTopicLinkSchema;
