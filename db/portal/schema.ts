import { Schema } from 'mongoose';
import type { IPortalDoc } from './portal';

// `draft` and `published` are Mixed on purpose: lib/portalValidate.ts is the
// gate, not Mongoose. Nothing but the services writes here.
export const PortalSchema = new Schema<IPortalDoc>(
  {
    key: { type: String, required: true, unique: true },
    draft: { type: Schema.Types.Mixed, required: true },
    published: { type: Schema.Types.Mixed, required: true },
    rev: { type: Number, default: 0 },
    draftUpdatedBy: String,
    draftUpdatedAt: Date,
    publishedBy: String,
    publishedAt: Date,
    publishedRev: { type: Number, default: 0 },
    editors: [
      {
        _id: false,
        username: { type: String, required: true },
        addedBy: { type: String, required: true },
        addedAt: { type: Date, required: true },
      },
    ],
  },
  { collection: 'portals', minimize: false }
);

export default PortalSchema;
