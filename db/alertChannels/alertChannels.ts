import { model, models, type Model } from 'mongoose';
import type { IAlertChannel } from './alertChannel';
import { AlertChannelSchema } from './schema';

const AlertChannel: Model<IAlertChannel> =
  (models.AlertChannel as Model<IAlertChannel>) ||
  model<IAlertChannel>('AlertChannel', AlertChannelSchema);

export default AlertChannel;
