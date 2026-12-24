// Filtering and ordering of the binder.
import type { ICardDef, IDeckEntry, TCardType, TKeyword } from '../types';
import { KEYWORD_LABELS } from '../logText';
import type { TCollection } from './collection';
import { copiesOf } from './validate';

export type TCatalogWhere = 'inDeck' | 'outOfDeck' | 'notOwned';
export type TCatalogOrder = 'cost' | 'name' | 'attack' | 'health';

export interface ICatalogFilter {
  query?: string;
  type?: TCardType;
  cost?: number;
  keyword?: TKeyword;
  where?: TCatalogWhere;
  /** 'cost' by default. */
  order?: TCatalogOrder;
}

export interface ICatalogContext {
  deck: IDeckEntry[];
  collection: TCollection;
  /** Printed rules text, so the search finds it. */
  textOf?: (card: ICardDef) => string;
  /** Monster family, shown and searchable. */
  familyOf?: (card: ICardDef) => string | undefined;
}

const COLLATOR = new Intl.Collator('pt-BR');
const TYPE_ORDER: TCardType[] = ['resource', 'creature', 'spell'];

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Every word of the query must appear in name, family, text or keywords. */
export const filterCards = (
  pool: ICardDef[],
  filter: ICatalogFilter,
  { deck, collection, textOf, familyOf }: ICatalogContext
): ICardDef[] => {
  const words = plain(filter.query ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const order = filter.order ?? 'cost';
  const costOf = (card: ICardDef) => card.cost.generic ?? 0;

  const matches = (card: ICardDef) => {
    if (card.token) return false;
    if (filter.type && card.type !== filter.type) return false;
    if (
      filter.cost &&
      (card.type === 'resource' || costOf(card) !== filter.cost)
    )
      return false;
    if (filter.keyword && !card.keywords?.includes(filter.keyword))
      return false;
    if (filter.where === 'inDeck' && !copiesOf(deck, card.id)) return false;
    if (filter.where === 'outOfDeck' && copiesOf(deck, card.id)) return false;
    if (
      filter.where === 'notOwned' &&
      (card.type === 'resource' || collection[card.id])
    )
      return false;
    if (!words.length) return true;
    const haystack = plain(
      [
        card.name,
        familyOf?.(card),
        textOf?.(card),
        card.flavor,
        ...(card.keywords ?? []).map((k) => KEYWORD_LABELS[k]),
      ].join(' ')
    );
    return words.every((word) => haystack.includes(word));
  };

  const compare = (a: ICardDef, b: ICardDef) => {
    if (order === 'cost') {
      return (
        costOf(a) - costOf(b) ||
        TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
      );
    }
    if (order === 'name') return 0;
    return (b[order] ?? -1) - (a[order] ?? -1);
  };

  return pool
    .filter(matches)
    .sort((a, b) => compare(a, b) || COLLATOR.compare(a.name, b.name));
};
