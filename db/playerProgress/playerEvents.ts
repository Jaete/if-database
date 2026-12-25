import { model, models, type Model } from 'mongoose';
import type { IPlayerEvent } from './playerProgress';
import { PlayerEventSchema } from './schema';

// Rebuilt on every evaluation of the module (like creationRolls): a model kept
// from before a schema change would silently drop the new fields.
if (models.PlayerEvent) delete models.PlayerEvent;

const PlayerEvent: Model<IPlayerEvent> = model<IPlayerEvent>(
  'PlayerEvent',
  PlayerEventSchema
);

export default PlayerEvent;
