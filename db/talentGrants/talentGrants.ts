import { models, model } from 'mongoose';
import type ITalentGrantDoc from './talentGrant.d';
import TalentGrantSchema from './schema';

const TalentGrantModel =
  models.TalentGrant ||
  model<ITalentGrantDoc>('TalentGrant', TalentGrantSchema);

export default TalentGrantModel;
