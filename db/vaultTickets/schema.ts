import { Schema } from 'mongoose';
import type { IVaultTicket } from './vaultTicket';
import { SealedSecretSchema } from '../forumAccountLinks/schema';

export const VaultTicketSchema = new Schema<IVaultTicket>(
  {
    kind: {
      type: String,
      enum: ['switch', 'pending', 'hit', 'code', 'revoke'],
      required: true,
    },
    expiresAt: { type: Date, required: true, expires: 0 },
    groupId: { type: String, index: true },
    tokenHash: { type: String, unique: true, sparse: true },
    forumUserId: { type: Number },
    pendingId: { type: String },
    grantMac: { type: String },
    usedAt: { type: Date },
    deviceHash: { type: String, index: true, sparse: true },
    typedName: { type: String },
    secret: { type: SealedSecretSchema, select: false },
    rateKey: { type: String, index: true, sparse: true },
    purpose: { type: String, enum: ['signup', 'email', 'authorise'] },
    subject: { type: String },
    channel: { type: String, enum: ['app', 'embed'] },
    unlocked: { type: [Number], default: undefined },
    codeMac: { type: String },
    currentMac: { type: String },
    attempts: { type: Number },
  },
  { timestamps: true }
);

VaultTicketSchema.set('collection', 'vault_tickets');
