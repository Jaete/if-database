// The working copy of a deck against the stored one. Pure: useDeck wraps it.
import type { IDeckEntry } from '../types';
import { copyLimit, ownedCopies } from './collection';
import { DECK_RULES } from './rules';
import {
  BOX_FULL_MESSAGE,
  copiesMessage,
  copiesOf,
  deckSizeOf,
  type IDeckContext,
} from './validate';

/** Why one more copy cannot go in (pt-BR); null when it can. */
export const addRefusal = (
  deck: IDeckEntry[],
  cardId: string,
  { cards, collection, rules = DECK_RULES }: IDeckContext
): string | null => {
  const count = copiesOf(deck, cardId);
  if (count >= copyLimit(collection, cards, cardId, rules)) {
    const owned = ownedCopies(collection, cards, cardId);
    return owned === Infinity
      ? BOX_FULL_MESSAGE
      : copiesMessage(owned, rules.maxCopies);
  }
  return deckSizeOf(deck) >= rules.boxLimit ? BOX_FULL_MESSAGE : null;
};

/** Changes one card's count by `delta`; a card at 0 leaves the list. */
export const changeCopies = (
  deck: IDeckEntry[],
  cardId: string,
  delta: number
): IDeckEntry[] => {
  const count = Math.max(0, copiesOf(deck, cardId) + delta);
  if (!deck.some((entry) => entry.cardId === cardId)) {
    return count ? [...deck, { cardId, count }] : deck;
  }
  return deck.flatMap((entry) => {
    if (entry.cardId !== cardId) return [entry];
    return count ? [{ cardId, count }] : [];
  });
};

/** Copies that went in and out of `saved` to reach `deck`. */
export const diffDecks = (
  saved: IDeckEntry[],
  deck: IDeckEntry[]
): { added: number; removed: number } => {
  let added = 0;
  let removed = 0;
  new Set([...saved, ...deck].map((entry) => entry.cardId)).forEach((id) => {
    const delta = copiesOf(deck, id) - copiesOf(saved, id);
    if (delta > 0) added += delta;
    else removed -= delta;
  });
  return { added, removed };
};

export interface IEditorState {
  saved: IDeckEntry[];
  deck: IDeckEntry[];
  past: IDeckEntry[][];
  /** Thrown away since the last edit: a save still in flight wins. */
  discarded?: boolean;
}

export type TEditorAction =
  | { type: 'load'; deck: IDeckEntry[] }
  | { type: 'add'; cardId: string; ctx: IDeckContext }
  | { type: 'remove'; cardId: string }
  | { type: 'replace'; deck: IDeckEntry[] }
  | { type: 'undo' }
  | { type: 'discard' }
  /** `deck` is what was sent; edits made meanwhile stay unsaved. */
  | { type: 'saved'; deck: IDeckEntry[] };

export const EMPTY_EDITOR: IEditorState = { saved: [], deck: [], past: [] };

const edit = (state: IEditorState, deck: IDeckEntry[]): IEditorState => ({
  ...state,
  deck,
  discarded: false,
  past: [...state.past, state.deck].slice(-DECK_RULES.maxUndo),
});

export const editorReducer = (
  state: IEditorState,
  action: TEditorAction
): IEditorState => {
  switch (action.type) {
    case 'load':
      return { saved: action.deck, deck: action.deck, past: [] };
    case 'add':
      return addRefusal(state.deck, action.cardId, action.ctx)
        ? state
        : edit(state, changeCopies(state.deck, action.cardId, 1));
    case 'remove':
      return copiesOf(state.deck, action.cardId)
        ? edit(state, changeCopies(state.deck, action.cardId, -1))
        : state;
    case 'replace':
      return edit(
        state,
        action.deck.map((entry) => ({ ...entry }))
      );
    case 'undo':
      return state.past.length
        ? {
            ...state,
            deck: state.past[state.past.length - 1],
            past: state.past.slice(0, -1),
          }
        : state;
    case 'discard':
      return {
        saved: state.saved,
        deck: state.saved,
        past: [],
        discarded: true,
      };
    case 'saved':
      // Leaving without saving while a save was in flight: what got stored
      // is the deck now, so the copy must not show up as changed.
      return state.discarded
        ? { saved: action.deck, deck: action.deck, past: [] }
        : { ...state, saved: action.deck };
  }
};
