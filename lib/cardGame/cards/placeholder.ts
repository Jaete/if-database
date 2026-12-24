import { BASE_CARDS } from './base';
import { GENERATED_CARDS } from './generated';
import type { IDeckEntry, TCardPool } from '../types';

// Placeholder set: the real cards will replace this data.

export const CARDS: TCardPool = Object.fromEntries(
  [...BASE_CARDS, ...GENERATED_CARDS].map((card) => [card.id, card])
);

export const DECK: IDeckEntry[] = [
  { cardId: 'veio-de-mana', count: 16 },
  { cardId: 'esqueleto', count: 2 },
  { cardId: 'caranguejo-cascalho', count: 2 },
  { cardId: 'zangao-soldado', count: 2 },
  { cardId: 'salamancer', count: 2 },
  { cardId: 'espirito-trapaceiro', count: 2 },
  { cardId: 'goblin-carniceiro', count: 2 },
  { cardId: 'lobo-miragem', count: 2 },
  { cardId: 'draugr', count: 1 },
  { cardId: 'lorde-goblin', count: 1 },
  { cardId: 'colosso-de-pedra', count: 1 },
  { cardId: 'wyvern-executor', count: 1 },
  { cardId: 'centelha-runica', count: 1 },
  { cardId: 'gole-de-hidromel', count: 1 },
  { cardId: 'bravura-de-taverna', count: 1 },
  { cardId: 'lanca-de-brasa', count: 1 },
  { cardId: 'boato-de-balcao', count: 1 },
  { cardId: 'exilio-nas-brumas', count: 1 },
];
