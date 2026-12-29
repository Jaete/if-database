import { Document } from 'mongoose';
import type {
  ICompendiumAccess,
  ICompendiumFields,
} from '../compendium/compendium';

/**
 * Uma magia do grimório — entidade própria, não mais um subdocumento da ficha.
 *
 * Os campos repetem os de `IPlayerSpell` porque são a mesma ficha de magia; a
 * diferença é de dono. `IPlayerSpell` descrevia a cópia que vivia dentro de um
 * jogador, e por isso carregava `prepared`, que é estado de quem conjura e não
 * da magia. Aqui esse campo não existe: ele ficou no vínculo (`IPlayerSpellRef`).
 *
 * `area` e `effect` não existiam na versão embutida. Aparecem nos tópicos do
 * fórum ("Área: linha de 9 metros", "Efeito: 2 raios") e eram perdidos na
 * importação.
 */
export interface ISpell extends Document, ICompendiumFields {
  name: string;
  slug: string;
  /** Círculo, de 0 (truques) a 9. Vem do formulário de importação. */
  circle: number;

  school?: string;
  /** Multiple classifications; `school` stays as the imported text. */
  schools?: string[];
  elements?: string[];
  functions?: string[];
  /** 2.0 authorization by class/archetype; `classIds` still feeds the screens. */
  access?: ICompendiumAccess[];
  classes?: string;
  castingTime?: string;
  components?: string;
  target?: string;
  area?: string;
  effect?: string;
  save?: string;
  spellResistance?: string;
  use?: string;
  description?: string;

  /** Personal Mana cost (class 2.0). Absent = not priced yet. */
  mpCost?: number | null;
  /** The "Proteção" classification some class 2.0 archetypes require. */
  protection?: boolean;

  /** URL da arte (paisagem). Vazio mostra o astrolábio no lugar. */
  image?: string;

  /**
   * Classes a que a magia pertence (N:N). Derivado do texto livre de
   * `classes`, que permanece como procedência — a seta é sempre
   * `classes` → `classIds`.
   */
  classIds?: string[];

  /** Tópico de onde veio, para reimportar e para citar a fonte. */
  sourceUrl?: string;
  importedAt?: Date;
}

export default ISpell;
