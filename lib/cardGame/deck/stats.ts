// The readings of the deck builder: balance, mana curve, test hand and the
// exact chance of a stuck hand. They warn; they never block.
import { shuffle } from '../rng';
import type { IDeckEntry, TCardPool, TCardType } from '../types';
import { DECK_RULES, type IDeckRules } from './rules';

export type TBalance =
  | 'almostEmpty'
  | 'tooMuchMana'
  | 'lowMana'
  | 'fewCreatures'
  | 'balanced';

export const BALANCE_LABELS: Record<TBalance, string> = {
  almostEmpty: 'Quase vazia',
  tooMuchMana: 'Mana demais',
  lowMana: 'Pouca mana',
  fewCreatures: 'Poucas criaturas',
  balanced: 'Bem equilibrado',
};

export interface ICurveColumn {
  cost: number;
  creatures: number;
  spells: number;
}

export interface IDeckTally {
  size: number;
  mana: number;
  creatures: number;
  spells: number;
  /** One column per cost, from 1 to at least 8; resources stay out. */
  curve: ICurveColumn[];
}

const MIN_CURVE_COST = 8;

export const tallyDeck = (deck: IDeckEntry[], cards: TCardPool): IDeckTally => {
  const byType: Record<TCardType, number> = {
    resource: 0,
    creature: 0,
    spell: 0,
  };
  const curve: ICurveColumn[] = Array.from(
    { length: MIN_CURVE_COST },
    (_, index) => ({ cost: index + 1, creatures: 0, spells: 0 })
  );
  deck.forEach(({ cardId, count }) => {
    const card = cards[cardId];
    if (!card) return;
    byType[card.type] += count;
    if (card.type === 'resource') return;
    const cost = card.cost.generic ?? 0;
    while (curve.length < cost) {
      curve.push({ cost: curve.length + 1, creatures: 0, spells: 0 });
    }
    const column = curve[cost - 1];
    if (!column) return;
    column[card.type === 'creature' ? 'creatures' : 'spells'] += count;
  });
  return {
    size: byType.resource + byType.creature + byType.spell,
    mana: byType.resource,
    creatures: byType.creature,
    spells: byType.spell,
    curve,
  };
};

/**
 * Veios above (positive) or below the ideal for a deck this size, and how far
 * off is still fine.
 */
export const manaBalance = (
  tally: IDeckTally,
  rules: IDeckRules = DECK_RULES
): { excess: number; tolerance: number } => {
  const [low, high] = rules.goodMana;
  return {
    excess: tally.size
      ? tally.mana - (tally.size * (low + high)) / 2 / rules.size
      : 0,
    tolerance: (tally.size * (high - low + 1)) / 2 / rules.size,
  };
};

export const balanceOf = (
  tally: IDeckTally,
  rules: IDeckRules = DECK_RULES
): TBalance => {
  if (tally.size < rules.minCardsForVerdict) return 'almostEmpty';
  const { excess, tolerance } = manaBalance(tally, rules);
  if (excess > tolerance) return 'tooMuchMana';
  if (excess < -tolerance) return 'lowMana';
  if (tally.creatures < Math.round(tally.size * rules.minCreatureShare)) {
    return 'fewCreatures';
  }
  return 'balanced';
};

const choose = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return result;
};

/** Exact chance (0 to 1) of a stuck opening hand; null with too few cards. */
export const stuckChance = (
  tally: IDeckTally,
  rules: IDeckRules = DECK_RULES
): number | null => {
  const { size, mana, creatures, spells } = tally;
  const hand = rules.handSize;
  if (size < hand) return null;
  const [low, high] = rules.handMana;
  let fine = 0;
  for (let m = low; m <= high; m++) {
    for (let c = 1; c <= hand - m; c++) {
      fine +=
        choose(mana, m) * choose(creatures, c) * choose(spells, hand - m - c);
    }
  }
  return Math.max(0, 1 - fine / choose(size, hand));
};

export type THandProblem = 'onlyMana' | 'noMana' | 'noCreature';

export const HAND_LABELS: Record<THandProblem | 'fine', string> = {
  onlyMana: 'Só mana na mão',
  noMana: 'Faltou mana',
  noCreature: 'Nenhuma criatura',
  fine: 'Dá para jogar',
};

export interface ITestHand {
  /** Card ids, cheapest first. */
  cards: string[];
  mana: number;
  creatures: number;
  spells: number;
  /** null when the hand is playable. */
  problem: THandProblem | null;
}

/** An opening hand from the deck; null with too few cards. */
export const drawTestHand = (
  deck: IDeckEntry[],
  cards: TCardPool,
  seed: number,
  rules: IDeckRules = DECK_RULES
): ITestHand | null => {
  const pile = deck.flatMap(({ cardId, count }) =>
    cards[cardId] ? Array<string>(count).fill(cardId) : []
  );
  if (pile.length < rules.handSize) return null;
  const hand = shuffle({ rng: seed | 0 }, pile)
    .slice(0, rules.handSize)
    .sort(
      (a, b) => (cards[a].cost.generic ?? 0) - (cards[b].cost.generic ?? 0)
    );
  const ofType = (type: TCardType) =>
    hand.filter((id) => cards[id].type === type).length;
  const mana = ofType('resource');
  const creatures = ofType('creature');
  const [low, high] = rules.handMana;
  let problem: THandProblem | null = null;
  if (mana > high) problem = 'onlyMana';
  else if (mana < low) problem = 'noMana';
  else if (!creatures) problem = 'noCreature';
  return { cards: hand, mana, creatures, spells: ofType('spell'), problem };
};
