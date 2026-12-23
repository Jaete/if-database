import { model, models, type Model } from 'mongoose';
import type { IVaultEmail } from './vaultEmail';
import { VaultEmailSchema } from './schema';

const VaultEmail: Model<IVaultEmail> =
  (models.VaultEmail as Model<IVaultEmail>) ||
  model<IVaultEmail>('VaultEmail', VaultEmailSchema);

export default VaultEmail;
