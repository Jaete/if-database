'use client';

import { useId } from 'react';
import {
  ADVENTURE_SORTS,
  type AdventureSort,
  type AdventureStatusFilter,
} from '@/lib/adventureAdminClient';
import { useCssHandles } from '@/hooks/useCssHandles';
import { SearchIcon } from '../../Icons';
import AdventureFiltersHandles from './handles';

interface IProps {
  status: AdventureStatusFilter;
  /** Global counts; null while the first answer has not come. */
  counts: { active: number; finished: number } | null;
  query: string;
  sort: AdventureSort;
  onStatus: (status: AdventureStatusFilter) => void;
  onQuery: (query: string) => void;
  onSort: (sort: AdventureSort) => void;
}

const AdventureFilters = ({
  status,
  counts,
  query,
  sort,
  onStatus,
  onQuery,
  onSort,
}: IProps) => {
  const handles = useCssHandles(AdventureFiltersHandles);
  const searchId = useId();
  const sortId = useId();

  const options: { value: AdventureStatusFilter; label: string; n?: number }[] =
    [
      {
        value: 'all',
        label: 'Todas',
        n: counts ? counts.active + counts.finished : undefined,
      },
      { value: 'active', label: 'Em andamento', n: counts?.active },
      { value: 'finished', label: 'Finalizadas', n: counts?.finished },
    ];

  return (
    <div className={handles.adventureFilters}>
      <div
        className={handles.adventureFiltersStatus}
        role="group"
        aria-label="Situação"
      >
        {options.map(({ value, label, n }) => (
          <button
            key={value}
            type="button"
            className={handles.adventureFiltersOption}
            aria-pressed={status === value}
            onClick={() => onStatus(value)}
          >
            {label}
            <span className={handles.adventureFiltersCount}>{n ?? '–'}</span>
          </button>
        ))}
      </div>

      <div className={handles.adventureFiltersSearch}>
        <label className={handles.adventureFiltersSrOnly} htmlFor={searchId}>
          Buscar aventura
        </label>
        <SearchIcon className={handles.adventureFiltersSearchIcon} />
        <input
          id={searchId}
          className={handles.adventureFiltersInput}
          type="search"
          placeholder="Buscar por título, narrador, personagem ou nº do tópico"
          autoComplete="off"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </div>

      <div>
        <label className={handles.adventureFiltersSrOnly} htmlFor={sortId}>
          Ordenar
        </label>
        <select
          id={sortId}
          className={handles.adventureFiltersSort}
          value={sort}
          onChange={(event) => onSort(event.target.value as AdventureSort)}
        >
          {ADVENTURE_SORTS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default AdventureFilters;
