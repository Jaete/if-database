'use client';

import {
  matcher,
  MOMENTS,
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

  const hasMoments = items.some((i) => i.moment);
  const hasLevels = items.some((i) => i.level);
  const groupings = [
    ...(hasMoments ? [{ value: 'moment', label: 'Por momento' }] : []),
    ...(hasLevels ? [{ value: 'level', label: 'Por nível' }] : []),
    { value: 'origin', label: 'Por origem' },
  ];
  // Grouping by level is useless when most entries have none (spell lists).
  const leveled = items.filter((i) => i.level).length;
  const fallback =
    !hasMoments && leveled * 2 < items.length ? 'origin' : groupings[0].value;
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
      (!filters.moment || i.moment === filters.moment) &&
      (!filters.archetype || i.archetype?.id === filters.archetype) &&
      (!filters.cost || i.cost === filters.cost) &&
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
  if (group === 'moment') {
    groups = [
      ...MOMENTS.map(([key, label, note]) =>
        bucket(
          key,
          label,
          sorted.filter((i) => i.moment === key),
          note
        )
      ),
      bucket(
        'none',
        'Sem ativação definida',
        sorted.filter((i) => !i.moment)
      ),
    ];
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
    groups = [...new Set(sorted.map(origin))].map((name) => {
      const list = sorted.filter((i) => origin(i) === name);
      return bucket(
        name,
        name,
        list,
        list[0].power.groupNote ?? list[0].archetype?.roles.join(', ')
      );
    });
  }

  const tags = [...new Set(items.flatMap((i) => i.power.tags))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  );
  const inUse = [
    filters.moment,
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
