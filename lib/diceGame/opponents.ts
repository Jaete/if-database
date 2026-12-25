/** Who sits across the dice table, and how the table texts call them. */
import type { TDiceStyle } from './rules';

export interface IFoe {
  /** How the table calls them, without the article. */
  name: string;
  feminine?: boolean;
}

export interface IOpponent extends IFoe {
  slug: string;
  fullName: string;
  temperament: string;
  line: string;
  /** Painting of them at their table (path under /public). */
  art?: string;
  /** How it takes risks; the house way when absent. */
  style?: TDiceStyle;
}

export const HOODED: IOpponent = {
  slug: 'encapuzado',
  name: 'Encapuzado',
  fullName: 'O Encapuzado',
  temperament: 'O de sempre',
  line: 'Não diz quem é. Só empurra os dados.',
  art: '/taverna/rivais/encapuzado.webp',
};

/** "o Encapuzado", "a Brunna". Prefix with "d" for "do" and "da". */
export const theFoe = ({ name, feminine }: IFoe) =>
  `${feminine ? 'a' : 'o'} ${name}`;

export const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

// The NPC records carry no grammatical gender yet.
const FEMININE = new Set(['brunna-punho-de-ferro', 'mirela-dois-vinteins']);

const TEMPERAMENT: Record<TDiceStyle, [string, string]> = {
  arrojado: ['Arrojado', 'Arrojada'],
  equilibrado: ['Equilibrado', 'Equilibrada'],
  conservador: ['Conservador', 'Conservadora'],
};

export const toOpponent = (npc: {
  slug: string;
  name: string;
  personality: string;
  portrait?: string;
  diceStyle?: TDiceStyle;
}): IOpponent => {
  const feminine = FEMININE.has(npc.slug);
  return {
    slug: npc.slug,
    // At the table nicknames are dropped: "Brunna Punho-de-Ferro" is "Brunna".
    name: npc.name
      .split(' ')
      .filter((word) => !word.includes('-'))
      .join(' '),
    feminine,
    fullName: npc.name,
    temperament: npc.diceStyle
      ? TEMPERAMENT[npc.diceStyle][feminine ? 1 : 0]
      : HOODED.temperament,
    line: npc.personality,
    art: npc.portrait,
    style: npc.diceStyle,
  };
};
