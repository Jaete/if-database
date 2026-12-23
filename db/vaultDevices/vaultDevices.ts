import { model, models, type Model } from 'mongoose';
import type { IVaultDevice } from './vaultDevice';
import { VaultDeviceSchema } from './schema';

const VaultDevice: Model<IVaultDevice> =
  (models.VaultDevice as Model<IVaultDevice>) ||
  model<IVaultDevice>('VaultDevice', VaultDeviceSchema);

export default VaultDevice;
