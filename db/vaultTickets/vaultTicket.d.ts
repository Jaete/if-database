import type { ISealedSecret } from '@/lib/vaultCrypto';

/**
 * Short lived records: single use switch tokens, pending account links and the
 * counters of the rate limits ('hit').
 */
export interface IVaultTicket {
  kind: 'switch' | 'pending' | 'hit';
  expiresAt: Date;
  groupId?: string;
  /** switch: hash of the token. */
  tokenHash?: string;
  /** switch to a linked account. */
  forumUserId?: number;
  /** switch: the password was typed in the request that minted the token. */
  grantMac?: string;
  /** switch to a pending account (the pending record's id). */
  pendingId?: string;
  usedAt?: Date;
  /** pending: the device that asked, the typed name and the password. */
  deviceHash?: string;
  typedName?: string;
  secret?: ISealedSecret;
  /** hit: what is being counted. */
  rateKey?: string;
}
