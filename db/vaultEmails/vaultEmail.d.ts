import type { ISealedSecret } from '@/lib/vaultCrypto';

/** The verified e-mail of an account group, sealed like the passwords. */
export interface IVaultEmail {
  groupId: string;
  secret: ISealedSecret;
  createdAt: Date;
  updatedAt: Date;
}
