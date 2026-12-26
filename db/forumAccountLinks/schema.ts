import { Schema } from 'mongoose';
import type { IForumAccountLink } from './forumAccountLink';

export const SealedSecretSchema = new Schema(
  {
    kid: { type: String, required: true },
    iv: { type: String, required: true },
    tag: { type: String, required: true },
    // Not `required`: an encrypted string is never empty, a password never is.
    data: { type: String, required: true },
  },
  { _id: false }
);

export const ForumAccountLinkSchema = new Schema<IForumAccountLink>(
  {
    groupId: { type: String, required: true, index: true },
    forumUserId: { type: Number, required: true, unique: true },
    forumUsername: { type: String, required: true },
    secret: { type: SealedSecretSchema, required: true, select: false },
    unverified: { type: Boolean },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);

ForumAccountLinkSchema.set('collection', 'forum_account_links');
