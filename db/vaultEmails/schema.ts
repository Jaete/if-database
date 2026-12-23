import { Schema } from 'mongoose';
import type { IVaultEmail } from './vaultEmail';
import { SealedSecretSchema } from '../forumAccountLinks/schema';

export const VaultEmailSchema = new Schema<IVaultEmail>(
  {
    groupId: { type: String, required: true, unique: true },
    secret: { type: SealedSecretSchema, required: true, select: false },
  },
  { timestamps: true }
);

VaultEmailSchema.set('collection', 'vault_emails');
