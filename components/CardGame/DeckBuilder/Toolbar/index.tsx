'use client';

import type { Ref } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type {
  ICatalogFilter,
  TCatalogOrder,
  TCatalogWhere,
} from '@/lib/cardGame/deck/catalog';
import { KEYWORD_LABELS } from '@/lib/cardGame/logText';
import type { TCardType, TKeyword } from '@/lib/cardGame/types';
import { ManaGemIcon } from '../../../Icons';
import ToolbarHandles from './handles';

const TYPES: [TCardType | undefined, string][] = [
  [undefined, 'Tudo'],
  ['creature', 'Criaturas'],
  ['spell', 'Feitiços'],
  ['resource', 'Veios de Mana'],
];
const COSTS = [1, 2, 3, 4, 5, 6, 7, 8];
const KEYWORDS = Object.keys(KEYWORD_LABELS) as TKeyword[];
const WHERES: [TCatalogWhere | undefined, string][] = [
  [undefined, 'Todas'],
  ['inDeck', 'No baralho'],
  ['outOfDeck', 'Fora'],
  ['notOwned', 'Ainda não tenho'],
];
const ORDERS: [TCatalogOrder, string][] = [
  ['cost', 'Custo'],
  ['name', 'Nome'],
  ['attack', 'Ataque'],
  ['health', 'Vida'],
];

interface IProps {
  filter: ICatalogFilter;
  onChange: (patch: ICatalogFilter) => void;
  searchRef: Ref<HTMLInputElement>;
}

/** Search, order and the index tabs and ribbons around the binder. */
const Toolbar = ({ filter, onChange, searchRef }: IProps) => {
  const handles = useCssHandles(ToolbarHandles);

  return (
    <>
      <div className={handles.deckBuilderFind}>
        <input
          ref={searchRef}
          type="text"
          className={handles.deckBuilderFindInput}
          value={filter.query ?? ''}
          autoComplete="off"
          spellCheck={false}
          placeholder="Procurar carta ou família"
          aria-label="Procurar por nome, família ou texto"
          onChange={(event) => onChange({ query: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && filter.query) {
              event.preventDefault();
              onChange({ query: '' });
            }
          }}
        />
        {filter.query && (
          <button
            type="button"
            className={handles.deckBuilderFindClear}
            aria-label="Limpar a busca"
            onClick={() => onChange({ query: '' })}
          >
            ×
          </button>
        )}
      </div>

      <label className={handles.deckBuilderSort}>
        Ordem:
        <select
          className={handles.deckBuilderSortSelect}
          value={filter.order}
          onChange={(event) =>
            onChange({ order: event.target.value as TCatalogOrder })
          }
        >
          {ORDERS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <div
        className={handles.deckBuilderWhere}
        role="group"
        aria-label="Onde a carta está"
      >
        {WHERES.map(([value, label]) => (
          <button
            key={label}
            type="button"
            className={handles.deckBuilderWhereButton}
            aria-pressed={filter.where === value}
            onClick={() =>
              onChange({
                where: filter.where === value ? undefined : value,
              })
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className={`${handles.deckBuilderTabs} ${handles.deckBuilderTabs}--type`}
        role="group"
        aria-label="Tipo de carta"
      >
        {TYPES.map(([value, label]) => (
          <button
            key={label}
            type="button"
            className={handles.deckBuilderTab}
            aria-pressed={filter.type === value}
            onClick={() =>
              onChange({ type: filter.type === value ? undefined : value })
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className={`${handles.deckBuilderTabs} ${handles.deckBuilderTabs}--cost`}
        role="group"
        aria-label="Custo em mana"
      >
        {COSTS.map((cost) => (
          <button
            key={cost}
            type="button"
            className={handles.deckBuilderTab}
            aria-pressed={filter.cost === cost}
            aria-label={`Custo ${cost}`}
            onClick={() =>
              onChange({ cost: filter.cost === cost ? undefined : cost })
            }
          >
            <ManaGemIcon className={handles.deckBuilderTabGem} />
            {cost}
          </button>
        ))}
      </div>

      <div
        className={handles.deckBuilderRibbons}
        role="group"
        aria-label="Habilidades"
      >
        {KEYWORDS.map((keyword) => (
          <button
            key={keyword}
            type="button"
            className={handles.deckBuilderRibbon}
            aria-pressed={filter.keyword === keyword}
            onClick={() =>
              onChange({
                keyword: filter.keyword === keyword ? undefined : keyword,
              })
            }
          >
            {KEYWORD_LABELS[keyword]}
          </button>
        ))}
      </div>
    </>
  );
};

export default Toolbar;
