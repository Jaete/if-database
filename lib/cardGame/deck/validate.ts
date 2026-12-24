import type { IDeckEntry, TCardPool } from '../types';
import { ownedCopies, type TCollection } from './collection';
import { DECK_RULES, type IDeckRules } from './rules';

export type TDeckIssueCode =
  | 'malformed'
  | 'unknownCard'
  | 'token'
  | 'invalidCount'
  | 'duplicate'
  | 'tooManyCopies'
  | 'notOwned'
  | 'boxFull'
  | 'wrongSize'
  | 'otherAccount';

export interface IDeckIssue {
  code: TDeckIssueCode;
  cardId?: string;
  /** pt-BR, ready to show. */
  message: string;
}

export interface IDeckValidation {
  size: number;
  /** Everything wrong with the list, `wrongSize` included. */
  issues: IDeckIssue[];
  /** May be stored as a draft. */
  savable: boolean;
  /** May be taken to the table. */
  playable: boolean;
}

export interface IDeckContext {
  cards: TCardPool;
  collection: TCollection;
  rules?: IDeckRules;
}

export const deckSizeOf = (deck: IDeckEntry[]): number =>
  deck.reduce((sum, entry) => sum + entry.count, 0);

export const copiesOf = (deck: IDeckEntry[], cardId: string): number =>
  deck.find((entry) => entry.cardId === cardId)?.count ?? 0;

/** What is missing (or left over) to close the box; null when it closes. */
export const sizeMessage = (
  size: number,
  rules: IDeckRules = DECK_RULES
): string | null => {
  const missing = rules.size - size;
  if (missing === 1) return 'Falta 1 carta para fechar a caixa.';
  if (missing > 1) return `Faltam ${missing} cartas para fechar a caixa.`;
  if (missing === -1) return 'A tampa não fecha: sobra 1 carta.';
  if (missing < -1) return `A tampa não fecha: sobram ${-missing} cartas.`;
  return null;
};

export const copiesMessage = (owned: number, maxCopies: number): string => {
  if (owned === 0) return 'Você ainda não tem esta carta.';
  if (owned < maxCopies) {
    return `Você só tem ${owned} ${owned === 1 ? 'cópia' : 'cópias'} desta carta.`;
  }
  return `No máximo ${maxCopies} cópias de cada carta.`;
};

export const BOX_FULL_MESSAGE = 'Não cabe mais nada na caixa.';

const isEntry = (value: unknown): value is IDeckEntry =>
  !!value &&
  typeof (value as IDeckEntry).cardId === 'string' &&
  typeof (value as IDeckEntry).count === 'number';

/** Takes `unknown` so the server can feed it a request body as it came. */
export const validateDeck = (
  input: unknown,
  { cards, collection, rules = DECK_RULES }: IDeckContext
): IDeckValidation => {
  const malformed: IDeckValidation = {
    size: 0,
    issues: [{ code: 'malformed', message: 'Lista de cartas inválida.' }],
    savable: false,
    playable: false,
  };
  // A legal list never has more entries than cards, so longer is junk.
  if (!Array.isArray(input) || input.length > rules.boxLimit) return malformed;
  if (!input.every(isEntry)) return malformed;

  const issues: IDeckIssue[] = [];
  const seen = new Set<string>();
  let size = 0;
  input.forEach(({ cardId, count }) => {
    const card = Object.hasOwn(cards, cardId) ? cards[cardId] : undefined;
    const fail = (code: TDeckIssueCode, message: string) =>
      issues.push({ code, cardId, message });

    if (!card) return fail('unknownCard', 'Há uma carta que não existe.');
    if (seen.has(cardId)) {
      return fail('duplicate', `${card.name} aparece duas vezes na lista.`);
    }
    seen.add(cardId);
    if (!Number.isInteger(count) || count <= 0) {
      return fail('invalidCount', `Quantidade inválida de ${card.name}.`);
    }
    size += count;
    if (card.token) {
      return fail('token', `${card.name} é uma ficha e não entra no baralho.`);
    }
    const owned = ownedCopies(collection, cards, cardId);
    if (owned === Infinity) return;
    if (count > Math.min(owned, rules.maxCopies)) {
      fail(
        count > rules.maxCopies ? 'tooManyCopies' : 'notOwned',
        `${card.name}: ${copiesMessage(owned, rules.maxCopies)}`
      );
    }
  });
  if (size > rules.boxLimit) {
    issues.push({ code: 'boxFull', message: BOX_FULL_MESSAGE });
  }

  const savable = !issues.length;
  const message = sizeMessage(size, rules);
  if (message) issues.push({ code: 'wrongSize', message });
  return { size, issues, savable, playable: !issues.length };
};

/**
 * Repairs a stored list after the card pool or the collection changed: what no
 * longer exists leaves, so the deck turns into a draft instead of breaking.
 */
export const sanitizeDeck = (
  deck: IDeckEntry[],
  { cards, collection, rules = DECK_RULES }: IDeckContext
): IDeckEntry[] => {
  let room = rules.boxLimit;
  const totals = new Map<string, number>();
  deck.forEach(({ cardId, count }) => {
    if (Number.isInteger(count) && count > 0) {
      totals.set(cardId, (totals.get(cardId) ?? 0) + count);
    }
  });
  return [...totals].flatMap(([cardId, count]) => {
    const owned = ownedCopies(collection, cards, cardId);
    const limit = owned === Infinity ? room : Math.min(owned, rules.maxCopies);
    const kept = Math.min(count, limit, room);
    room -= kept;
    return kept > 0 ? [{ cardId, count: kept }] : [];
  });
};

/** Copies of a stored list that `sanitizeDeck` had to leave out. */
export const droppedCopies = (
  stored: IDeckEntry[],
  kept: IDeckEntry[]
): number =>
  stored.reduce(
    (sum, { count }) =>
      Number.isInteger(count) && count > 0 ? sum + count : sum,
    0
  ) - deckSizeOf(kept);
