import { Schema } from 'mongoose';
import { isImageUrl } from '../../lib/imageUrl';
import type IDeity from './deity';
import type {
  IDeityDomain,
  IDeityRef,
  IDeityRelations,
  IDeitySection,
  IDivineTrait,
} from './deity';

const SectionSchema = new Schema<IDeitySection>(
  {
    key: { type: String, required: true },
    title: { type: String, required: true },
    text: { type: String, default: '' },
    sub: { type: Boolean },
  },
  { _id: false }
);

const RefSchema = new Schema<IDeityRef>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    note: { type: String },
  },
  { _id: false }
);

const RelationsSchema = new Schema<IDeityRelations>(
  {
    text: { type: String, default: '' },
    refs: { type: [RefSchema], default: [] },
  },
  { _id: false }
);

const DomainRefSchema = new Schema<IDeityDomain>(
  {
    label: { type: String, required: true },
    slug: { type: String },
  },
  { _id: false }
);

const TraitSchema = new Schema<IDivineTrait>(
  {
    name: { type: String, required: true },
    text: { type: String, default: '' },
    effect: { type: String, default: '' },
    legacy: { type: Boolean, default: true },
    needsReview: { type: Boolean, default: true },
  },
  { _id: false }
);

const DeitySchema = new Schema<IDeity>(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    epithet: { type: String },
    image: {
      type: String,
      validate: {
        validator: (value?: string) => !value || isImageUrl(value),
        message: 'Use um link http(s) ou uma imagem enviada.',
      },
    },
    art: {
      type: new Schema(
        {
          src: { type: String, required: true },
          from: { type: String, required: true },
        },
        { _id: false }
      ),
    },
    summary: { type: String, default: '' },
    category: {
      type: String,
      enum: ['maior', 'antigo', 'novo'],
      required: true,
    },
    gender: { type: String, enum: ['f', 'm'] },
    sections: { type: [SectionSchema], default: [] },
    powerLevel: { type: String },
    tendency: { type: String },
    plane: { type: String },
    titles: { type: [String], default: [] },
    portfolio: { type: [String], default: [] },
    allies: { type: RelationsSchema, default: () => ({}) },
    rivals: { type: RelationsSchema, default: () => ({}) },
    artifact: { type: String },
    sacredGem: { type: String },
    sacredColor: { type: String },
    sacredMonth: { type: String },
    sacredSymbol: { type: String },
    element: { type: String },
    divineTrait: { type: TraitSchema },
    domains: { type: [DomainRefSchema], default: [] },
    subdomains: { type: [String], default: [] },
    favoriteWeapons: { type: [String], default: [] },
    orderName: { type: String },
    sourcePostId: { type: Number },
    importHash: { type: String },
  },
  { timestamps: true }
);

DeitySchema.set('collection', 'deities');

export default DeitySchema;
