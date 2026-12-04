import { model, models, type Model } from 'mongoose';
import type { IPortalRevision } from '../portal/portal';
import { PortalRevisionSchema } from './schema';

const PortalRevision: Model<IPortalRevision> =
  (models.PortalRevision as Model<IPortalRevision>) ||
  model<IPortalRevision>('PortalRevision', PortalRevisionSchema);

export default PortalRevision;
