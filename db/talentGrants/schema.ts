import { Schema } from 'mongoose';
import type ITalentGrantDoc from './talentGrant.d';

/**
 * `grants` é guardado como veio de `ITalentGrant`: a forma muda por `target.kind`
 * e quem escreve (o script e a staff) é quem a valida, então o schema não a
 * tipa campo a campo.
 */
const TalentGrantSchema = new Schema<ITalentGrantDoc>(
  {
    ref: { type: String, required: true, unique: true },
    classSlug: { type: String, index: true },
    sourceKind: {
      type: String,
      required: true,
      enum: ['talent', 'feature', 'arch', 'cat', 'general', 'race'],
    },
    sourceName: { type: String, required: true },
    sourceLevel: Number,
    grants: { type: Schema.Types.Mixed, default: [] },
    curated: { type: Boolean, default: false },
    reviewed: { type: Boolean, default: false },
    sourceText: String,
    updatedBy: String,
  },
  { timestamps: true }
);

export default TalentGrantSchema;
