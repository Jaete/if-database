import type { Types } from 'mongoose';

/** A medal held by a forum ACCOUNT (not by a sheet). */
export default interface IMedalGrant {
  medalId: Types.ObjectId;
  forumUserId: number;
  grantedAt: Date;
  grantedBy: string;
  grantedByForumUserId?: number;
}
