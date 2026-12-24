// Games offered at /taverna. A new game is one entry here plus its own route
// folder at app/(app)/taverna/<slug>/. Pure: safe anywhere.
export interface ITavernGame {
  slug: string;
  name: string;
  description: string;
}

export const TAVERN_GAMES: readonly ITavernGame[] = [
  {
    slug: 'cartas',
    name: 'Cartas',
    description:
      'Um duelo na mesa contra o Encapuzado, com criaturas do bestiário.',
  },
  {
    slug: 'dados',
    name: 'Seis Ossos',
    description:
      'Dados de osso num copo de couro, contra o Encapuzado. Arrisque ou guarde.',
  },
];
