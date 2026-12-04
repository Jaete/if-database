import { models, model } from 'mongoose';
import type { IItemCategoryDoc } from './itemCategory.d';
import ItemCategorySchema from './schema';

const ItemCategoryModel =
  models.ItemCategory ||
  model<IItemCategoryDoc>('ItemCategory', ItemCategorySchema);

export default ItemCategoryModel;
