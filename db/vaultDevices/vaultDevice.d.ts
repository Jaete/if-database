export interface IVaultDevice {
  tokenHash: string;
  groupId: string;
  /** Accounts whose password was typed on this browser, sorted. */
  unlocked: number[];
  /** Keyed hash binding the token to its group, channel and unlocked list. */
  mac: string;
  /** Which cookie holds it: first party, or the partitioned one of the embed. */
  channel: 'app' | 'embed';
  expiresAt: Date;
}
