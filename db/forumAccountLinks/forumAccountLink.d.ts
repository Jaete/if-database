import type { ISealedSecret } from '@/lib/vaultCrypto';

export interface IForumAccountLink {
  groupId: string;
  forumUserId: number;
  /** Real forum name (what the forum login form accepts). */
  forumUsername: string;
  secret: ISealedSecret;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
