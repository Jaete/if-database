import { model, models, type Model } from 'mongoose';
import type { IForumAccountLink } from './forumAccountLink';
import { ForumAccountLinkSchema } from './schema';

const ForumAccountLink: Model<IForumAccountLink> =
  (models.ForumAccountLink as Model<IForumAccountLink>) ||
  model<IForumAccountLink>('ForumAccountLink', ForumAccountLinkSchema);

export default ForumAccountLink;
