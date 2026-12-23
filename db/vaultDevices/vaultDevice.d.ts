export interface IVaultDevice {
  tokenHash: string;
  groupId: string;
  /** Accounts whose password was typed on this browser, sorted. */
  unlocked: number[];
  /** Keyed hash binding the token to its group and unlocked list. */
  mac: string;
  expiresAt: Date;
}
