// The binder: filters, the open spread and the leaf in the air.
import { useCallback, useMemo, useState } from 'react';
import { describeRules } from '../../GameCard/cardText';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import { filterCards, type ICatalogFilter } from '@/lib/cardGame/deck/catalog';
import type { TCollection } from '@/lib/cardGame/deck/collection';
import type { ICardDef, IDeckEntry } from '@/lib/cardGame/types';

export const PAGE_SIZE = 9;
const SPREAD_SIZE = PAGE_SIZE * 2;

export const CATALOG = Object.values(CARDS).filter((card) => !card.token);

const texts = new Map<string, string>();
const textOf = (card: ICardDef) => {
  let text = texts.get(card.id);
  if (text === undefined) {
    text = describeRules(card, CARDS).join(' ');
    texts.set(card.id, text);
  }
  return text;
};

export interface ITurn {
  from: number;
  forward: boolean;
}

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useBinder = (
  deck: IDeckEntry[],
  collection: TCollection,
  families: Record<string, string>
) => {
  const [filter, setFilter] = useState<ICatalogFilter>({ order: 'cost' });
  const [page, setPage] = useState(0);
  const [turning, setTurning] = useState<ITurn | null>(null);

  const shown = useMemo(
    () =>
      filterCards(CATALOG, filter, {
        deck,
        collection,
        textOf,
        familyOf: (card) => families[card.id],
      }),
    [filter, deck, collection, families]
  );
  const spreads = Math.max(1, Math.ceil(shown.length / SPREAD_SIZE));
  const spread = Math.min(page, spreads - 1);

  const change = useCallback((patch: ICatalogFilter) => {
    setTurning(null);
    setPage(0);
    setFilter((current) => ({ ...current, ...patch }));
  }, []);
  const clear = useCallback(() => {
    setTurning(null);
    setPage(0);
    setFilter(({ order }) => ({ order }));
  }, []);
  const turn = (step: number) => {
    const next = Math.max(0, Math.min(spreads - 1, spread + step));
    if (next === spread) return;
    setTurning(
      reducedMotion() ? null : { from: spread, forward: next > spread }
    );
    setPage(next);
  };
  const jump = (next: number) => {
    setTurning(null);
    setPage(next);
  };
  const endTurn = useCallback(() => setTurning(null), []);

  /** The nine pockets of a page; even pages are on the left. */
  const pageCards = (index: number) =>
    shown.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE);

  return {
    filter,
    change,
    clear,
    shown,
    spread,
    spreads,
    turning,
    turn,
    jump,
    endTurn,
    pageCards,
  };
};

export type TBinder = ReturnType<typeof useBinder>;
