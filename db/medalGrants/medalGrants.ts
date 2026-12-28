import { model, models, type Model } from 'mongoose';
import type IMedalGrant from './medalGrant';
import MedalGrantSchema from './schema';

const MedalGrant =
  (models.MedalGrant as Model<IMedalGrant>) ||
  model<IMedalGrant>('MedalGrant', MedalGrantSchema);

export default MedalGrant;
