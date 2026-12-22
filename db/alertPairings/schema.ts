import { Schema } from 'mongoose';
import type { IAlertPairing } from './alertPairing';

export const AlertPairingSchema = new Schema<IAlertPairing>(
  {
    codeHash: { type: String, required: true, unique: true },
    forumUserId: { type: Number, required: true, index: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'alertPairings' }
);

AlertPairingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
