import { model, models, type Model } from 'mongoose';
import type { IAdventureLog } from './adventureLog';
import { AdventureLogSchema } from './schema';

const AdventureLog: Model<IAdventureLog> =
  (models.AdventureLog as Model<IAdventureLog>) ||
  model<IAdventureLog>('AdventureLog', AdventureLogSchema);

export default AdventureLog;
