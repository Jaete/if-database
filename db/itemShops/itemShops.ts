import { models, model } from 'mongoose';
import type { IItemShopDoc } from './itemShop.d';
import ItemShopSchema from './schema';

const ItemShopModel =
  models.ItemShop || model<IItemShopDoc>('ItemShop', ItemShopSchema);

export default ItemShopModel;
