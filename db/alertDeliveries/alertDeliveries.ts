import { model, models, type Model } from 'mongoose';
import type { IAlertDelivery } from './alertDelivery';
import { AlertDeliverySchema } from './schema';

const AlertDelivery: Model<IAlertDelivery> =
  (models.AlertDelivery as Model<IAlertDelivery>) ||
  model<IAlertDelivery>('AlertDelivery', AlertDeliverySchema);

export default AlertDelivery;
