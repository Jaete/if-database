import { Schema } from 'mongoose';
import { isImageUrl } from '../../lib/imageUrl';
import type IRace from './race.d';
import type {
  IEvolution,
  IRaceChoiceRule,
  IRaceImage,
  IRaceLineage,
  IRaceTrait,
  ISubrace,
} from './race.d';

/**
 * Links gravados vêm de texto livre na edição e são renderizados para todo
 * visitante (`href`, `src`). Só http(s) passa — nada de `javascript:` ou
 * `data:`.
 */
const HTTP_URL = {
  validator: (value?: string) => !value || /^https?:\/\//i.test(value),
  message: 'Use um link http(s).',
};

/** Igual, mais a imagem enviada ao app (`/api/images/<id>`, relativa). */
const IMAGE_URL = {
  validator: (value?: string) => !value || isImageUrl(value),
  message: 'Use um link http(s) ou uma imagem enviada.',
};

const ImageSchema = new Schema<IRaceImage>(
  {
    url: { type: String, required: true, validate: IMAGE_URL },
    focus: String,
  },
  { _id: false }
);

const MetaSchema = new Schema(
  {
    type: String,
    usage: String,
    action: String,
    range: String,
    duration: String,
    choice: String,
    condition: String,
    replaces: String,
    status: { type: String, enum: ['pending'] },
    note: String,
    extra: {
      type: [new Schema({ label: String, value: String }, { _id: false })],
      default: undefined,
    },
  },
  { _id: false }
);

const TableSchema = new Schema(
  {
    head: { type: [String], default: [] },
    rows: { type: [[String]], default: [] },
  },
  { _id: false }
);

const TraitOptionSchema = new Schema<IRaceTrait>(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    meta: { type: MetaSchema, default: undefined },
    table: { type: TableSchema, default: undefined },
  },
  { _id: false }
);

// Opções só descem um nível: o fórum nunca aninha uma escolha dentro de outra,
// e um schema recursivo complicaria a validação à toa.
const TraitSchema = new Schema<IRaceTrait>(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    meta: { type: MetaSchema, default: undefined },
    table: { type: TableSchema, default: undefined },
    options: { type: [TraitOptionSchema], default: undefined },
  },
  { _id: false }
);

/** Os campos que raça e sub-raça compartilham (`IRaceProfile`). */
const profileFields = {
  access: { type: String, enum: ['convencional', 'restrito', 'exclusivo'] },
  rarity: String,
  exclusiveOf: String,
  epithet: String,
  aka: String,
  height: String,
  maturity: String,
  longevity: String,
  facts: {
    type: [new Schema({ label: String, value: String }, { _id: false })],
    default: undefined,
  },
  availability: {
    type: new Schema(
      { sex: { type: String, enum: ['M', 'F'] }, note: String },
      { _id: false }
    ),
    default: undefined,
  },
  familyLineExamples: { type: [String], default: undefined },
  history: String,
  behavior: String,
  physical: String,
  abilityScoreIncrease: String,
  // Correção da staff para a leitura do texto acima: `CON+2, FOR+1, LIVRE+1`.
  // Vazio = vale o texto (ver lib/raceRules.ts).
  abilityBonusOverride: String,
  // "Concede na criação": `pericias:1=Variedade Genética, talentos:1, idiomas:1,
  // versatil:1` (ver lib/raceRules.ts).
  creationGrants: String,
  age: String,
  alignment: String,
  size: String,
  speed: String,
  languages: String,
  // Lista separada por vírgula que vale no lugar da leitura do texto de idiomas.
  languagesOverride: String,
  traits: { type: [TraitSchema], default: [] },
  notes: { type: [String], default: undefined },
};

const SubraceSchema = new Schema<ISubrace>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    group: String,
    image: ImageSchema,
    crest: { type: String, validate: IMAGE_URL },
    ...profileFields,
  },
  { _id: false }
);

const EvolutionSchema = new Schema<IEvolution>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    image: ImageSchema,
    origin: String,
    ...profileFields,
  },
  { _id: false }
);

const LineageSchema = new Schema<IRaceLineage>(
  { slug: String, name: String, element: String, color: String },
  { _id: false }
);

const ChoiceRuleSchema = new Schema<IRaceChoiceRule>(
  {
    kind: {
      type: String,
      enum: ['hybridHeritage', 'dominantBlood'],
      required: true,
    },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    points: { type: Number, min: 1 },
  },
  { _id: false }
);

const RaceSchema = new Schema<IRace>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, index: true },
    unique: { type: Boolean, default: false },
    summary: String,
    images: { type: [ImageSchema], default: [] },
    crest: { type: String, validate: IMAGE_URL },
    ...profileFields,
    baseOnlyTraits: { type: [TraitSchema], default: undefined },
    subraces: { type: [SubraceSchema], default: [] },
    lineages: { type: [LineageSchema], default: undefined },
    evolutions: { type: [EvolutionSchema], default: undefined },
    managed: { type: Boolean, default: undefined },
    choiceRules: { type: [ChoiceRuleSchema], default: undefined },
    sourceUrl: { type: String, validate: HTTP_URL },
    importedAt: Date,
  },
  { timestamps: true }
);

export default RaceSchema;
