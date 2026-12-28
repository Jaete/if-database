import { Schema } from 'mongoose';
import type IMedalGrant from './medalGrant';

const MedalGrantSchema = new Schema<IMedalGrant>({
  medalId: { type: Schema.Types.ObjectId, ref: 'Medal', required: true },
  forumUserId: { type: Number, required: true },
  grantedAt: { type: Date, required: true },
  grantedBy: { type: String, required: true },
  grantedByForumUserId: { type: Number },
});

MedalGrantSchema.index({ medalId: 1, forumUserId: 1 }, { unique: true });
MedalGrantSchema.index({ forumUserId: 1, grantedAt: -1 });
MedalGrantSchema.set('collection', 'medalgrants');

export default MedalGrantSchema;
