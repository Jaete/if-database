import { Schema } from 'mongoose';
import type IDeificOrder from './deificOrder';
import type { IOrderAbility, IOrderAspect, IOrderSpell } from './deificOrder';

const AbilitySchema = new Schema<IOrderAbility>(
  {
    name: { type: String, required: true },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const SpellSchema = new Schema<IOrderSpell>(
  {
    name: { type: String, required: true },
    level: { type: Number },
    spellSlug: { type: String },
  },
  { _id: false }
);

const AspectSchema = new Schema<IOrderAspect>(
  {
    kind: {
      type: String,
      enum: ['impeto', 'amparo', 'revelacao'],
      required: true,
    },
    name: { type: String, required: true },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const DeificOrderSchema = new Schema<IDeificOrder>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    deitySlug: { type: String, required: true, index: true },
    classSlug: { type: String, required: true },
    levelOneAbility: { type: AbilitySchema },
    grantedSpells: { type: [SpellSchema], default: [] },
    channeling: {
      type: new Schema(
        {
          sagrada: { type: AbilitySchema },
          sombria: { type: AbilitySchema },
        },
        { _id: false }
      ),
    },
    aspects: { type: [AspectSchema], default: [] },
  },
  { timestamps: true }
);

DeificOrderSchema.set('collection', 'deificorders');

export default DeificOrderSchema;
