import { model, models, type Model } from 'mongoose';
import type IMedal from './medal';
import MedalSchema from './schema';

const Medal =
  (models.Medal as Model<IMedal>) || model<IMedal>('Medal', MedalSchema);

export default Medal;
