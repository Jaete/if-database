import { Schema } from 'mongoose';
import type ITalentDoc from './talent.d';

/**
 * O slug é derivado do nome sem acento nem caixa, e é único: é ele que faz a
 * reimportação do tópico atualizar os talentos no lugar em vez de duplicá-los.
 */
const TalentDocSchema = new Schema<ITalentDoc>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },

    category: { type: String, index: true },
    // Presente = talento só dessa classe (slug da classe). Ausente = geral.
    classSlug: { type: String, index: true },
    // Como o documento nasceu quando não veio do tópico (ex.: 'grant-gap').
    source: String,

    prerequisites: String,
    benefit: String,
    normal: String,
    special: String,
    slotIncrease: String,
    description: String,
    // Ausente = detectar pelo texto (lib/stackableTalent.ts); true/false é
    // decisão de quem edita e sobrevive à reimportação.
    stackable: Boolean,

    sourceUrl: String,
    importedAt: Date,
  },
  { timestamps: true }
);

export default TalentDocSchema;
