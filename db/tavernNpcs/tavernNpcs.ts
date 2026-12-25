import { model, models, type Model } from 'mongoose';
import type ITavernNpc from './tavernNpc';
import TavernNpcSchema from './schema';

const TavernNpcModel: Model<ITavernNpc> =
  models.TavernNpc || model<ITavernNpc>('TavernNpc', TavernNpcSchema);

export default TavernNpcModel;
