import { Document } from 'mongoose';
import type { IKitCost } from '../classes/classKit';
import type {
  ICompendiumFields,
  TRequirementNode,
} from '../compendium/compendium';

/**
 * Um talento geral — entidade própria, como a magia do grimório.
 *
 * Só os GERAIS moram aqui. Os talentos de classe continuam dentro do documento
 * da classe (`ICharacterClass.talents`), onde a importação do tópico da classe
 * já os põe, pela mesma razão de as características de classe não terem
 * coleção: eles só existem no contexto daquela classe, são lidos junto dela e
 * nunca são compartilhados. Quem soma as duas listas é
 * `services/talent.service.ts`, para quem escolhe na ficha ver uma lista só.
 *
 * A diferença para a magia é que o talento geral vale para qualquer
 * personagem: não há `classIds` aqui, só a `category` que o tópico do fórum
 * usa para agrupá-los (Combate, Metamágica, Reserva, Estilo...).
 */
export interface ITalentDoc extends Document, ICompendiumFields {
  name: string;
  slug: string;

  /**
   * A categoria do fórum: cada post do tópico de talentos é uma
   * ("Talentos Gerais", "Talento de Combate", "Metacanto"...). É o eixo pelo
   * qual a página agrupa e filtra.
   */
  category?: string;

  /**
   * Escopo de classe: o slug da classe dona do talento. Ausente = geral. Mora
   * aqui, e não em `classes.talents`, porque a reimportação do tópico da
   * classe substitui o documento inteiro e apagaria o que fosse acrescentado.
   */
  classSlug?: string;
  /** Origem de um talento criado fora da importação (ex.: 'grant-gap'). */
  source?: string;

  /** "Pré-requisitos:" do tópico. Ausente quando a linha trazia só "—". */
  prerequisites?: string;
  /** Structured version of `prerequisites`; not evaluated yet. */
  requirements?: TRequirementNode;
  /** "Benefício:" — o que o talento faz. */
  benefit?: string;
  /** "Normal:" — o que quem não tem o talento fica impedido de fazer. */
  normal?: string;
  /** "Especial:" — observações fora do padrão. */
  special?: string;
  /** "Aumento de Slot:" — só nos de metamágica e metacanto. */
  slotIncrease?: string;
  /** The 2.0 version of `slotIncrease`: extra resource spent. */
  costIncrease?: IKitCost;

  /** O que não casou com nenhum rótulo conhecido, preservado em vez de perdido. */
  description?: string;

  /**
   * O talento pode ser pego mais de uma vez. Ausente = decidir pelo texto
   * (`isStackableTalent`); um valor gravado vence a detecção, e a importação
   * do tópico não o sobrescreve.
   */
  stackable?: boolean;

  /** Tópico de onde veio, para reimportar e para citar a fonte. */
  sourceUrl?: string;
  importedAt?: Date;
}

export default ITalentDoc;
