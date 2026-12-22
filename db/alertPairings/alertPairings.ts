import { model, models, type Model } from 'mongoose';
import type { IAlertPairing } from './alertPairing';
import { AlertPairingSchema } from './schema';

const AlertPairing: Model<IAlertPairing> =
  (models.AlertPairing as Model<IAlertPairing>) ||
  model<IAlertPairing>('AlertPairing', AlertPairingSchema);

export default AlertPairing;
