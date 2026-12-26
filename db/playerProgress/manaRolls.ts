import { model, models, type Model } from 'mongoose';
import type { IHpRoll } from './playerProgress';
import { HpRollSchema } from './schema';

/**
 * Roll of the Mana die of a class 2.0. Same shape as the hit point roll, in its
 * own collection: one roll per sheet and level.
 */
const schema = HpRollSchema.clone();
schema.set('collection', 'manarolls');

const ManaRoll: Model<IHpRoll> =
  (models.ManaRoll as Model<IHpRoll>) || model<IHpRoll>('ManaRoll', schema);

export default ManaRoll;
