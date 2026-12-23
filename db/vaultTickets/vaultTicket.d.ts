import type { ISealedSecret } from '@/lib/vaultCrypto';

/**
 * Short lived records: single use switch tokens, pending account links, e-mail
 * codes, "disconnect everything" links and the counters of the rate limits.
 */
export interface IVaultTicket {
  kind: 'switch' | 'pending' | 'hit' | 'code' | 'revoke';
  expiresAt: Date;
  groupId?: string;
  /** switch, code, revoke: hash of the token. */
  tokenHash?: string;
  /** switch to a linked account. */
  forumUserId?: number;
  /** switch: the password was typed in the request that minted the token. */
  grantMac?: string;
  /** switch to a pending account (the pending record's id). */
  pendingId?: string;
  usedAt?: Date;
  /**
   * pending, e-mail code: the device that asked. switch with a typed password:
   * the device to unlock once the token is redeemed.
   */
  deviceHash?: string;
  typedName?: string;
  /** pending: the password. code: the address the code was sent to. */
  secret?: ISealedSecret;
  /** hit: what is being counted. */
  rateKey?: string;
  /** code: what it confirms and for whom. */
  purpose?: 'signup' | 'email' | 'authorise';
  subject?: string;
  channel?: 'app' | 'embed';
  unlocked?: number[];
  codeMac?: string;
  /** code, e-mail change: the second code, sent to the old address. */
  currentMac?: string;
  attempts?: number;
}
