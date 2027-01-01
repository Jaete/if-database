import { Schema } from 'mongoose';
import type IDomain from './domain';
import type { IDomainPower, IDomainSpell } from './domain';

const PowerSchema = new Schema<IDomainPower>(
  {
    level: { type: Number, required: true },
    name: { type: String, required: true },
    text: { type: String, required: true },
  },
  { _id: false }
);

const SpellSchema = new Schema<IDomainSpell>(
  {
    level: { type: Number, required: true },
    name: { type: String, required: true },
    spellSlug: { type: String },
  },
  { _id: false }
);

const DomainSchema = new Schema<IDomain>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    group: { type: String },
    description: { type: String },
    powers: { type: [PowerSchema], default: undefined },
    grantedSpells: { type: [SpellSchema], default: undefined },
    importHash: { type: String },
  },
  { timestamps: true }
);

DomainSchema.set('collection', 'domains');

export default DomainSchema;
