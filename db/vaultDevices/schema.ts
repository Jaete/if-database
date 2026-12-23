import { Schema } from 'mongoose';
import type { IVaultDevice } from './vaultDevice';

export const VaultDeviceSchema = new Schema<IVaultDevice>(
  {
    tokenHash: { type: String, required: true, unique: true },
    groupId: { type: String, required: true, index: true },
    unlocked: { type: [Number], default: [] },
    mac: { type: String, required: true },
    channel: { type: String, enum: ['app', 'embed'], required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true }
);

VaultDeviceSchema.set('collection', 'vault_devices');
