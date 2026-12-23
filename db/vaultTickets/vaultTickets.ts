import { model, models, type Model } from 'mongoose';
import type { IVaultTicket } from './vaultTicket';
import { VaultTicketSchema } from './schema';

const VaultTicket: Model<IVaultTicket> =
  (models.VaultTicket as Model<IVaultTicket>) ||
  model<IVaultTicket>('VaultTicket', VaultTicketSchema);

export default VaultTicket;
