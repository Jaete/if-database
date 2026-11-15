import { models, model } from 'mongoose';
import type { IItemDoc } from './item.d';
import ItemSchema from './schema';

const ItemModel = models.Item || model<IItemDoc>('Item', ItemSchema);

export default ItemModel;
