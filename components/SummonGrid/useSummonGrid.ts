'use client';

import { useState } from 'react';
import type { ISummonView } from '@/db/summons/summon';

const optionsOf = (all: string, values: (string | undefined)[]) => [
  { value: '', label: all },
  ...[...new Set(values.filter((v): v is string => !!v))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((v) => ({ value: v, label: v })),
];

/** A choice whose last species went away counts as none. */
const kept = (options: { value: string }[], value: string) =>
  options.some((o) => o.value === value) ? value : '';

export const useSummonGrid = (summons: ISummonView[]) => {
  const [chosenClass, setClass] = useState('');
  const [chosenArchetype, setArchetype] = useState('');
  const [chosenFamily, setFamily] = useState('');

  const classes = optionsOf(
    'Todas',
    summons.map((s) => s.origin?.className)
  );
  const className = kept(classes, chosenClass);
  const archetypes = optionsOf(
    'Todos',
    summons
      .filter((s) => !className || s.origin?.className === className)
      .map((s) => s.origin?.archetypeName)
  );
  const archetype = kept(archetypes, chosenArchetype);
  const families = optionsOf(
    'Todas',
    summons.map((s) => s.family)
  );
  const family = kept(families, chosenFamily);

  return {
    classes,
    className,
    chooseClass: (next: string) => {
      setClass(next);
      setArchetype('');
    },
    archetypes,
    archetype,
    setArchetype,
    families,
    family,
    setFamily,
    filtersActive: !!(className || archetype || family),
    filter: (s: ISummonView) =>
      (!className || s.origin?.className === className) &&
      (!archetype || s.origin?.archetypeName === archetype) &&
      (!family || s.family === family),
    clear: () => {
      setClass('');
      setArchetype('');
      setFamily('');
    },
  };
};
