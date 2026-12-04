import { model, models, type Model } from 'mongoose';
import type { IPortalDoc } from './portal';
import { PortalSchema } from './schema';

const Portal: Model<IPortalDoc> =
  (models.Portal as Model<IPortalDoc>) ||
  model<IPortalDoc>('Portal', PortalSchema);

export default Portal;
