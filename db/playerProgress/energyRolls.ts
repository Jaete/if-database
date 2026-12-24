import { model, models, type Model } from 'mongoose';
import type { IHpRoll } from './playerProgress';
import { HpRollSchema } from './schema';

/**
 * Roll of the energy die (Chi) of a class 2.0. Same shape as the hit point roll,
 * in its own collection: `hprolls` allows one roll per sheet and level.
 */
const schema = HpRollSchema.clone();
schema.set('collection', 'energyrolls');

const EnergyRoll: Model<IHpRoll> =
  (models.EnergyRoll as Model<IHpRoll>) || model<IHpRoll>('EnergyRoll', schema);

export default EnergyRoll;
