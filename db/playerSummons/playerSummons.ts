import { model, models, type Model } from 'mongoose';
import type { IPlayerSummonDoc } from './playerSummon';
import PlayerSummonSchema from './schema';

const PlayerSummon =
  (models.PlayerSummon as Model<IPlayerSummonDoc>) ||
  model<IPlayerSummonDoc>('PlayerSummon', PlayerSummonSchema);

export default PlayerSummon;
