export interface IVaultDevice {
  tokenHash: string;
  groupId: string;
  /** Which cookie holds it: first party, or the partitioned one of the embed. */
  channel: 'app' | 'embed';
  expiresAt: Date;
}
