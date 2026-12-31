/**
 * What the catalog pages of the class screen (Habilidades, Técnicas, Magias
 * and the search) show: the strip of groups, the filtered sections and the
 * reading sequence. Pure.
 */
import { pageOfItem, type TCatalogPage } from './pages';
import { hasKind, matcher, norm, type IRepItem } from './screen';
import type { IClassView } from './types';

export type TCatalogView = TCatalogPage | 'busca';

export const isCatalogView = (id: string): id is TCatalogView =>
  id === 'habilidades' ||
  id === 'tecnicas' ||
  id === 'magias' ||
  id === 'busca';

export interface ICatalogFilters {
  /** Only what the character reaches: level and archetype. */
  only: boolean;
  activation: string;
  archetype: string;
  cost: string;
  tag: string;
  school: string;
  func: string;
}

export const NO_FILTERS: ICatalogFilters = {
  only: false,
  activation: '',
  archetype: '',
  cost: '',
  tag: '',
  school: '',
  func: '',
};

export const hasFilters = (filters: ICatalogFilters) =>
  Object.values(filters).some(Boolean);

export interface ICharacter {
  level: number;
  arc: string;
}

export interface ICatalogSection {
  /** The strip group it belongs to. */
  tab: string;
  id: string;
  title: string;
  note?: string;
  /** Level that opens the section, when the whole of it shares one. */
  level?: number;
  items: IRepItem[];
}

export interface ICatalogTab {
  id: string;
  label: string;
  note?: string;
  items: IRepItem[];
}

export interface ICatalog {
  /** Everything of the page, before the filters. */
  all: IRepItem[];
  found: IRepItem[];
  tabs: ICatalogTab[];
  /** `all` (index), `res` (search rows) or a tab id. */
  group: string;
  sections: ICatalogSection[];
  /** Rows with the reader beside them; otherwise the index. */
  rows: boolean;
  /** The items with a reading page, in the order shown. */
  seq: IRepItem[];
}

export interface ICatalogInput extends ICharacter {
  view: IClassView;
  items: IRepItem[];
  page: TCatalogView;
  query: string;
  filters: ICatalogFilters;
  group: string;
  /** Staff: groups that can receive a new entry stay even when empty. */
  keepEmpty?: boolean;
}

export const reaches = (item: IRepItem, { level, arc }: ICharacter) =>
  item.level <= level && (!arc || !item.archetype || item.archetype.id === arc);

export const passes = (
  item: IRepItem,
  filters: ICatalogFilters,
  character: ICharacter
) =>
  (!filters.only || reaches(item, character)) &&
  hasKind(item, filters.activation) &&
  (!filters.archetype || item.archetype?.id === filters.archetype) &&
  (!filters.cost || item.cost === filters.cost) &&
  (!filters.tag || item.power.tags.includes(filters.tag)) &&
  (!filters.school || !!item.power.schools?.includes(filters.school)) &&
  (!filters.func || !!item.power.functions?.includes(filters.func));

/** The strip group an item is read in. */
export function tabOfItem(
  item: IRepItem,
  page: TCatalogView,
  arc: string,
  current?: string
): string {
  if (page === 'busca') return 'res';
  if (page === 'tecnicas') return item.archetype ? 'exc' : `n${item.level}`;
  if (page === 'magias') {
    return item.linked ? `c:${item.power.group ?? ''}` : item.tab;
  }
  if (item.tab !== 'arq') return item.tab;
  return current === 'meu' && item.archetype?.id === arc ? 'meu' : 'arq';
}

const byLevel = (items: IRepItem[]) =>
  [...items].sort((a, b) => a.level - b.level);

const levelsOf = (items: IRepItem[]) =>
  [...new Set(items.map((i) => i.level))].sort((a, b) => a - b);

/** One section per archetype, in the order of the class. */
const byArchetype = (
  view: IClassView,
  items: IRepItem[],
  arc: string,
  tab: string
): ICatalogSection[] =>
  view.archetypes.map((a) => ({
    tab,
    id: `${tab}:${a.id}`,
    title: a.name,
    note: arc === a.id ? 'o seu' : undefined,
    items: byLevel(items.filter((i) => i.archetype?.id === a.id)),
  }));

const byGeneralLevel = (
  items: IRepItem[],
  level: number,
  tabOf: (n: number) => string
): ICatalogSection[] =>
  levelsOf(items).map((n) => ({
    tab: tabOf(n),
    id: `n${n}`,
    title: n ? `Nível ${n}` : 'Sem nível',
    note: n && n <= level ? 'ao alcance' : undefined,
    level: n || undefined,
    items: items.filter((i) => i.level === n),
  }));

function abilitySections(
  input: ICatalogInput,
  items: IRepItem[],
  group: string
): ICatalogSection[] {
  const { view, arc, level } = input;
  const base = items.filter((i) => i.tab === 'base');
  if (group === 'base') return byGeneralLevel(base, level, () => 'base');

  const talents = items.filter((i) => i.tab === 'tal');
  const talentLists = [...new Set(talents.map((i) => i.power.group ?? ''))];
  return [
    {
      tab: 'base',
      id: 'base',
      title: view.edition === 2 ? 'Da classe' : 'Características',
      items: byLevel(base),
    },
    ...byArchetype(
      view,
      items.filter((i) => i.tab === 'arq'),
      arc,
      'arq'
    ),
    ...talentLists.map((name) => {
      const list = talents.filter((i) => (i.power.group ?? '') === name);
      return {
        tab: 'tal',
        id: `tal:${name}`,
        title: name || 'Talentos da classe',
        note: list[0]?.power.groupNote,
        items: list,
      };
    }),
    ...view.lists.map((l) => ({
      tab: `l.${l.id}`,
      id: `l.${l.id}`,
      title: l.name,
      items: items.filter((i) => i.tab === `l.${l.id}`),
    })),
  ];
}

/** Grimoire spells by circle; a list of the document is one section. */
function spellSections(
  { view, level }: ICatalogInput,
  items: IRepItem[]
): ICatalogSection[] {
  return view.lists.flatMap((l): ICatalogSection[] => {
    const own = items.filter((i) => i.tab === `l.${l.id}`);
    if (!l.linked) {
      return [{ tab: `l.${l.id}`, id: `l.${l.id}`, title: l.name, items: own }];
    }
    // The list already comes in circle order.
    return [...new Set(own.map((i) => i.power.group ?? ''))].map((circle) => {
      const spells = own.filter((i) => (i.power.group ?? '') === circle);
      const opens = spells[0]?.level;
      return {
        tab: `c:${circle}`,
        id: `c:${circle}`,
        title: circle,
        note: opens && opens > level ? `nível ${opens}` : undefined,
        level: opens || undefined,
        items: spells,
      };
    });
  });
}

function sectionsOf(
  input: ICatalogInput,
  items: IRepItem[],
  group: string
): ICatalogSection[] {
  const { view, arc, level, page } = input;
  if (page === 'magias') return spellSections(input, items);
  if (page === 'habilidades') return abilitySections(input, items, group);
  if (page === 'tecnicas') {
    return [
      ...byGeneralLevel(
        items.filter((i) => !i.archetype),
        level,
        (n) => `n${n}`
      ),
      ...byArchetype(view, items, arc, 'exc'),
    ];
  }
  return (
    [
      ['habilidades', 'Habilidades'],
      ['tecnicas', 'Técnicas'],
      ['magias', 'Magias'],
    ] as const
  ).map(([id, title]) => ({
    tab: 'res',
    id,
    title,
    items: items.filter((i) => pageOfItem(view, i) === id),
  }));
}

/** "Truques", "3º". */
const circleLabel = (name: string) => name.replace(/ Círculo$/, '');

function tabsFor(
  input: ICatalogInput,
  all: IRepItem[],
  found: IRepItem[]
): ICatalogTab[] {
  const { view, page, arc, level, keepEmpty } = input;
  if (page === 'busca') return [];

  /** `always`: shown even with nothing in it (the staff adds there). */
  const tab = (
    id: string,
    label: string,
    note: string | undefined,
    test: (i: IRepItem) => boolean,
    always = false
  ): ICatalogTab[] =>
    all.some(test) || (always && keepEmpty)
      ? [{ id, label, note, items: found.filter(test) }]
      : [];

  if (page === 'habilidades') {
    const archetypes = view.archetypes.filter((a) => !a.reserved).length;
    const mine = view.archetypes.find((a) => a.id === arc);
    return [
      ...tab(
        'base',
        view.edition === 2 ? 'Da classe' : 'Características',
        'todo mundo tem',
        (i) => i.tab === 'base',
        true
      ),
      ...tab(
        'arq',
        'De arquétipo',
        `${archetypes} ${archetypes === 1 ? 'caminho' : 'caminhos'}`,
        (i) => i.tab === 'arq'
      ),
      ...(mine
        ? tab(
            'meu',
            mine.name,
            'o seu arquétipo',
            (i) => i.tab === 'arq' && i.archetype?.id === arc
          )
        : []),
      ...tab('tal', 'Talentos', 'da classe', (i) => i.tab === 'tal', true),
      ...view.lists
        .filter((l) => pageOfItem(view, { tab: `l.${l.id}` }) === page)
        .flatMap((l) =>
          tab(
            `l.${l.id}`,
            l.name,
            'lista',
            (i) => i.tab === `l.${l.id}`,
            // A relation list is edited in its own window.
            !l.linked && l.kind !== 'relacao'
          )
        ),
    ];
  }

  if (page === 'tecnicas') {
    return [
      ...levelsOf(all.filter((i) => !i.archetype)).flatMap((n) =>
        tab(
          `n${n}`,
          n ? `N${n}` : 'Gerais',
          n && n <= level ? 'ao alcance' : 'geral',
          (i) => !i.archetype && i.level === n
        )
      ),
      ...tab('exc', 'Exclusivas', 'de arquétipo', (i) => !!i.archetype),
    ];
  }

  return view.lists
    .filter((l) => pageOfItem(view, { tab: `l.${l.id}` }) === 'magias')
    .flatMap((l) => {
      const inList = (i: IRepItem) => i.tab === `l.${l.id}`;
      if (!l.linked) return tab(`l.${l.id}`, l.name, 'lista', inList, true);
      const circles = [
        ...new Set(all.filter(inList).map((i) => i.power.group ?? '')),
      ];
      return circles.flatMap((circle) => {
        const test = (i: IRepItem) =>
          inList(i) && (i.power.group ?? '') === circle;
        const opens = all.find(test)?.level;
        return tab(
          `c:${circle}`,
          circleLabel(circle),
          !opens ? undefined : opens <= level ? 'aberto' : `nível ${opens}`,
          test
        );
      });
    });
}

export function buildCatalog(input: ICatalogInput): ICatalog {
  const { view, items, page, query, filters } = input;
  let all: IRepItem[];
  if (page === 'busca') {
    const matches = query.trim() ? matcher(query) : null;
    const byName = (i: IRepItem) => Number(!!matches?.(norm(i.power.name)));
    // Name hits first.
    all = items
      .filter((i) => !matches || matches(i.haystack))
      .sort((a, b) => byName(b) - byName(a));
  } else {
    all = items.filter((i) => pageOfItem(view, i) === page);
  }
  const found = all.filter((i) => passes(i, filters, input));
  const tabs = tabsFor(input, all, found);
  const group =
    page === 'busca'
      ? 'res'
      : tabs.some((t) => t.id === input.group)
        ? input.group
        : 'all';
  const shown =
    group === 'all' || group === 'res'
      ? found
      : tabs.find((t) => t.id === group)!.items;
  const sections = sectionsOf(input, shown, group).filter(
    (s) => s.items.length
  );
  const rows = group !== 'all';
  return {
    all,
    found,
    tabs,
    group,
    sections,
    rows,
    // A spell opens its own screen: it is never read beside the list.
    seq: rows
      ? sections.flatMap((s) => s.items).filter((i) => !i.power.spell)
      : [],
  };
}
