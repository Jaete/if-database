import { model, models, type Model } from 'mongoose';
import type { IAdventure } from './adventure';
import { AdventureSchema } from './schema';

const Adventure: Model<IAdventure> =
  (models.Adventure as Model<IAdventure>) ||
  model<IAdventure>('Adventure', AdventureSchema);

export default Adventure;
