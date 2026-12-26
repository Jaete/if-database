import type { ISealedSecret } from '@/lib/vaultCrypto';

export interface IForumAccountLink {
  groupId: string;
  forumUserId: number;
  /** Real forum name (what the forum login form accepts). */
  forumUsername: string;
  secret: ISealedSecret;
  /**
   * The saved password was last replaced from another account of the group, so
   * it proves nothing: the app must not open a session on it by itself.
   */
  unverified?: boolean;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
