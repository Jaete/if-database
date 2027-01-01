import { model, models, type Model } from 'mongoose';
import type IDeity from './deity';
import DeitySchema from './schema';

const Deity =
  (models.Deity as Model<IDeity>) || model<IDeity>('Deity', DeitySchema);

export default Deity;
