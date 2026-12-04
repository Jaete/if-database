import { Document } from 'mongoose';
import type { ITalentGrant } from '../../lib/talentGrants';

/**
 * As concessões de talento de UMA origem (talento de classe, característica,
 * habilidade de arquétipo, item de lista, talento geral ou raça).
 *
 * Mora numa coleção própria, e não dentro da classe, porque a reimportação do
 * tópico da classe (`findOneAndReplace`) apaga o que foi curado dentro dela.
 * `ref` é a chave estável de origem (`lib/talentGrants.ts`).
 */
export type TalentGrantSourceKind =
  'talent' | 'feature' | 'arch' | 'cat' | 'general' | 'race';

export interface ITalentGrantDoc extends Document {
  /** `talent:<classe>:<chave>`, `feature:…`, `arch:…`, `cat:…`, `general:…`, `race:…`. */
  ref: string;
  /** Slug da classe dona; ausente nos gerais e nos raciais. */
  classSlug?: string;
  sourceKind: TalentGrantSourceKind;
  /** O nome legível da origem ("Estilo do Atirador"). */
  sourceName: string;
  /** Nível em que a origem vale; ausente = o nível em que foi tomada. */
  sourceLevel?: number;
  grants: ITalentGrant[];
  /** true = editado à mão: o script de aplicar nunca sobrescreve. */
  curated: boolean;
  /** true = a staff conferiu o que o leitor entendeu do texto. */
  reviewed: boolean;
  /** O trecho do texto de onde saíram as concessões, para a ficha mostrar. */
  sourceText?: string;
  updatedBy?: string;
}

export default ITalentGrantDoc;
