import { Schema } from 'mongoose';
import type IDomain from './domain';

const DomainSchema = new Schema<IDomain>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
  },
  { timestamps: true }
);

DomainSchema.set('collection', 'domains');

export default DomainSchema;
