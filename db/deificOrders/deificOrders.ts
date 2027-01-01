import { model, models, type Model } from 'mongoose';
import type IDeificOrder from './deificOrder';
import DeificOrderSchema from './schema';

const DeificOrder =
  (models.DeificOrder as Model<IDeificOrder>) ||
  model<IDeificOrder>('DeificOrder', DeificOrderSchema);

export default DeificOrder;
