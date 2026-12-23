import { model, models, type Model } from 'mongoose';
import type { IHybridRow } from './hybridRow.d';
import { HybridRowSchema } from './schema';

const HybridRowModel =
  (models.HybridRow as Model<IHybridRow>) ||
  model<IHybridRow>('HybridRow', HybridRowSchema);

export default HybridRowModel;
