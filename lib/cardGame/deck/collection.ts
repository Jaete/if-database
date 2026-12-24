// What an account owns, kept apart from what is in its deck: cards will be
// bought later. Resources are free and unlimited, so they are never listed.
import type { TCardPool } from '../types';
import { DECK_RULES, type IDeckRules } from './rules';

/** cardId -> copies owned. */
export type TCollection = Record<string, number>;

/** For now every account owns the whole catalogue. */
export const fullCollection = (
  cards: TCardPool,
  rules: IDeckRules = DECK_RULES
): TCollection =>
  Object.fromEntries(
    Object.values(cards)
      .filter((card) => !card.token && card.type !== 'resource')
      .map((card) => [card.id, rules.maxCopies])
  );

/** `Infinity` for resources, 0 for tokens and unknown cards. */
export const ownedCopies = (
  collection: TCollection,
  cards: TCardPool,
  cardId: string
): number => {
  const card = Object.hasOwn(cards, cardId) ? cards[cardId] : undefined;
  if (!card || card.token) return 0;
  if (card.type === 'resource') return Infinity;
  return Object.hasOwn(collection, cardId) ? collection[cardId] : 0;
};

/** The most copies of a card a deck of this account can hold. */
export const copyLimit = (
  collection: TCollection,
  cards: TCardPool,
  cardId: string,
  rules: IDeckRules = DECK_RULES
): number => {
  const owned = ownedCopies(collection, cards, cardId);
  return owned === Infinity ? rules.boxLimit : Math.min(rules.maxCopies, owned);
};
