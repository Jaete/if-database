'use client';

import {
  groupsByKind,
  hasKind,
  matcher,
  tabsOf,
  type IRepItem,
} from '@/lib/classView/screen';
import type { IScreen } from '../useClassScreen';

export interface IRepGroup {
  id: string;
  title: string;
  note?: string;
  items: IRepItem[];
}

/** Filtering and grouping of the repertoire, over the screen's filter state. */
export function useRepertoire(screen: IScreen) {
  const { view, items, edit, query, filters, level, arc } = screen;

  const tabs = tabsOf(view)
    .map((tab) => ({
      ...tab,
      count: items.filter((i) => i.tab === tab.id).length,
    }))
    .filter(
      (tab) =>
        tab.count > 0 || (!!edit?.addPower && /^(base|tal|l\.)/.test(tab.id))
    );
  const tab = tabs.some((t) => t.id === filters.tab) ? filters.tab : 'all';

  // The spells tab has no activation to group by: its origin is the circle.
  const linkedTab = view.lists.some((l) => l.linked && `l.${l.id}` === tab);
  const own = items.filter((i) => !i.linked);
  const hasKinds = !linkedTab && own.some((i) => i.kind);
  const hasLevels = items.some((i) => i.level);
  const groupings = [
    ...(hasKinds ? [{ value: 'kind', label: 'Por ativação' }] : []),
    ...(hasLevels ? [{ value: 'level', label: 'Por nível' }] : []),
    { value: 'origin', label: linkedTab ? 'Por círculo' : 'Por origem' },
  ];
  // Grouping by level is useless when most entries have none (spell lists).
  const leveled = own.filter((i) => i.level).length;
  const fallback =
    linkedTab || (!hasKinds && leveled * 2 < own.length)
      ? 'origin'
      : groupings[0].value;
  const group = groupings.some((g) => g.value === filters.group)
    ? filters.group
    : fallback;

  const mine = (i: IRepItem) =>
    i.level <= level && (!arc || !i.archetype || i.archetype.id === arc);
  const matches = query.trim() ? matcher(query) : null;
  const found = items.filter(
    (i) =>
      (tab === 'all' || i.tab === tab) &&
      (!filters.only || mine(i)) &&
      hasKind(i, filters.activation) &&
      (!filters.archetype || i.archetype?.id === filters.archetype) &&
      (!filters.cost || (!i.linked && i.cost === filters.cost)) &&
      (!filters.tag || i.power.tags.includes(filters.tag)) &&
      (!matches || matches(i.haystack))
  );

  // Name hits first, then level.
  const byName = matcher(query);
  const sorted = [...found].sort(
    (a, b) =>
      (matches
        ? Number(byName(b.power.name.toLowerCase())) -
          Number(byName(a.power.name.toLowerCase()))
        : 0) || a.level - b.level
  );

  const bucket = (
    id: string,
    title: string,
    list: IRepItem[],
    note?: string
  ): IRepGroup => ({
    id,
    title,
    note,
    items: list,
  });

  let groups: IRepGroup[];
  if (group === 'kind') {
    groups = groupsByKind(sorted);
  } else if (group === 'level') {
    groups = [...new Set(sorted.map((i) => i.level))]
      .sort((a, b) => a - b)
      .map((n) =>
        bucket(
          `lv${n}`,
          n ? `Nível ${n}` : 'Sem nível',
          sorted.filter((i) => i.level === n),
          n && n <= level ? 'você já alcança' : undefined
        )
      );
  } else {
    const origin = (i: IRepItem) =>
      i.power.group ?? (i.archetype ? i.archetype.name : i.from);
    // Circle groups come last and keep circle order, whatever the sort did.
    const names = new Set([
      ...sorted.filter((i) => !i.linked).map(origin),
      ...items.filter((i) => i.linked).map(origin),
    ]);
    groups = [...names].map((name) => {
      const list = sorted.filter((i) => origin(i) === name);
      return bucket(
        name,
        name,
        list,
        list[0]?.power.groupNote ?? list[0]?.archetype?.roles.join(', ')
      );
    });
  }

  const tags = [...new Set(items.flatMap((i) => i.power.tags))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  );
  const inUse = [
    filters.activation,
    filters.archetype,
    filters.cost,
    filters.tag,
  ].filter(Boolean).length;

  return {
    tabs,
    tab,
    groupings,
    group,
    found,
    groups: groups.filter((g) => g.items.length),
    tags,
    inUse,
    canFilterMine: items.some((i) => i.level > 1 || i.archetype),
    dirty: !!(query || inUse || filters.only || tab !== 'all'),
  };
}
