import { models, model } from 'mongoose';
import type { IItemTopicLinkDoc } from './itemTopicLink.d';
import ItemTopicLinkSchema from './schema';

const ItemTopicLinkModel =
  models.ItemTopicLink ||
  model<IItemTopicLinkDoc>('ItemTopicLink', ItemTopicLinkSchema);

export default ItemTopicLinkModel;
