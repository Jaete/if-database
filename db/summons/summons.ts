import { model, models, type Model } from 'mongoose';
import type { ISummon } from './summon';
import SummonSchema from './schema';

const Summon =
  (models.Summon as Model<ISummon>) || model<ISummon>('Summon', SummonSchema);

export default Summon;
