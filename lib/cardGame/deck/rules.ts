import { RULES } from '../rules';

/** Deck building rules as data (placeholders, like the rest of the game). */
export interface IDeckRules {
  /** Cards needed to sit at the table. */
  size: number;
  /** Per card; resources are unlimited. */
  maxCopies: number;
  /** A draft may overflow up to here. */
  boxLimit: number;
  /** Veios in a balanced deck of `size` cards. */
  goodMana: readonly [number, number];
  minCreatureShare: number;
  /** Below this the deck is too small for a balance verdict. */
  minCardsForVerdict: number;
  handSize: number;
  /** An opening hand outside this range of veios (or with no creature) is stuck. */
  handMana: readonly [number, number];
  maxUndo: number;
}

export const DECK_RULES: IDeckRules = {
  size: RULES.deckSize,
  maxCopies: 4,
  boxLimit: RULES.deckSize + 20,
  goodMana: [15, 18],
  minCreatureShare: 0.3,
  minCardsForVerdict: 8,
  handSize: RULES.openingHand,
  handMana: [2, 5],
  maxUndo: 80,
};
