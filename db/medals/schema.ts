import { Schema } from 'mongoose';
import { MEDAL_DESCRIPTION_MAX, MEDAL_TITLE_MAX } from '../../lib/medal';
import type IMedal from './medal';

const MedalSchema = new Schema<IMedal>(
  {
    title: { type: String, required: true, maxlength: MEDAL_TITLE_MAX },
    description: {
      type: String,
      required: true,
      maxlength: MEDAL_DESCRIPTION_MAX,
    },
    icon: { type: String, required: true },
    createdBy: { type: String, required: true },
    createdByForumUserId: { type: Number },
  },
  { timestamps: true }
);

MedalSchema.set('collection', 'medals');

export default MedalSchema;
