import { Schema } from 'mongoose';
import type { IPortalRevision } from '../portal/portal';

export const PortalRevisionSchema = new Schema<IPortalRevision>(
  {
    portalKey: { type: String, required: true },
    at: { type: Date, required: true },
    by: { type: String, required: true },
    action: { type: String, enum: ['publish', 'restore'], required: true },
    content: { type: Schema.Types.Mixed, required: true },
    rev: { type: Number, required: true },
  },
  { collection: 'portalrevisions', minimize: false }
);
PortalRevisionSchema.index({ portalKey: 1, at: -1 });

export default PortalRevisionSchema;
