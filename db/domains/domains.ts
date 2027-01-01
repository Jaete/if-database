import { model, models, type Model } from 'mongoose';
import type IDomain from './domain';
import DomainSchema from './schema';

const Domain =
  (models.Domain as Model<IDomain>) || model<IDomain>('Domain', DomainSchema);

export default Domain;
