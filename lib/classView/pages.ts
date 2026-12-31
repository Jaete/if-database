/**
 * Which page of the class screen each piece of the view belongs to, and the
 * counts shown beside the pages. Pure.
 */
import { parse } from '../gameText/parse';
import type { IRepItem } from './screen';
import type { IClassView, IClassViewList } from './types';

export type TCatalogPage = 'habilidades' | 'tecnicas' | 'magias';

/** A list goes to "Magias" when it is one of spells; any other to "Habilidades". */
export const isSpellList = (list: IClassViewList) =>
  !!list.linked ||
  list.kind === 'magias' ||
  list.items.some((item) => !!item.spell);

export function pageOfTab(view: IClassView, tab: string): TCatalogPage {
  if (tab === 'tec') return 'tecnicas';
  const list = view.lists.find((l) => `l.${l.id}` === tab);
  return list && isSpellList(list) ? 'magias' : 'habilidades';
}

export const pageOfItem = (view: IClassView, item: Pick<IRepItem, 'tab'>) =>
  pageOfTab(view, item.tab);

/** The shared rules as one text: a blank line keeps each stored item a block. */
export const rulesText = (view: IClassView) => view.sharedRules.join('\n\n');

/**
 * The number beside "Regras": the titles (`##`); in a text without titles,
 * the paragraphs. A `###` does not turn a class into one with titles.
 */
export function rulesCount(view: IClassView) {
  const blocks = parse(rulesText(view), 0);
  const titles = blocks.filter((b) => b.type === 'h2').length;
  return (
    titles || blocks.filter((b) => b.type === 'p').length || view.stances.length
  );
}
