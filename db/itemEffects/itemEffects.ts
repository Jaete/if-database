import { models, model } from 'mongoose';
import type { IItemEffectDef } from './itemEffect.d';
import ItemEffectSchema from './schema';

const ItemEffectModel =
  models.ItemEffect || model<IItemEffectDef>('ItemEffect', ItemEffectSchema);

export default ItemEffectModel;
