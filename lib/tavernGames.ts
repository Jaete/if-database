// Games offered at /taverna. A new game is one entry here plus its own route
// folder at app/(app)/taverna/<slug>/. Pure: safe anywhere.
export interface ITavernGame {
  slug: string;
  name: string;
  description: string;
  // Cut-out table (transparent, people included) and the side of the room it
  // takes. A game without art is listed as a plain sign under the title.
  art?: { image: string; seat: 'left' | 'right' };
}

export const TAVERN_GAMES: readonly ITavernGame[] = [
  {
    slug: 'cartas',
    name: 'Cartas',
    description:
      'Um duelo na mesa contra o Encapuzado, com criaturas do bestiário.',
    art: { image: '/taverna/hub/mesa-cartas.webp', seat: 'left' },
  },
  {
    slug: 'dados',
    name: 'Seis Ossos',
    description:
      'Dados de osso num copo de couro, contra o Encapuzado. Arrisque ou guarde.',
    art: { image: '/taverna/hub/mesa-dados.webp', seat: 'right' },
  },
];
