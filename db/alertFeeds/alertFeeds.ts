import { model, models, type Model } from 'mongoose';
import type { IAlertFeed } from './alertFeed';
import { AlertFeedSchema } from './schema';

const AlertFeed: Model<IAlertFeed> =
  (models.AlertFeed as Model<IAlertFeed>) ||
  model<IAlertFeed>('AlertFeed', AlertFeedSchema);

export default AlertFeed;
