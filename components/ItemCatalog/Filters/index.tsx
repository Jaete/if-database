'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  shopIdOf,
  type ICategoryView,
  type IItemFilters,
  type IShopView,
} from '@/lib/itemCatalog';
import { TIERS } from '@/lib/itemFormat';
import { FilterIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemField from '../../ItemField';
import ItemSearch from '../../ItemSearch';
import Modal from '../../Modal';
import ItemFiltersHandles from './handles';

interface IProps {
  filters: IItemFilters;
  onChange: (patch: Partial<IItemFilters>) => void;
  onClear: () => void;
  // Categorias da loja escolhida (ou todas), para a folha do celular.
  categories: ICategoryView[];
  shops: IShopView[];
  activeCount: number;
  visibleCount: number;
}

const digits = (value: string): number | null => {
  const clean = value.replace(/\D/g, '');
  return clean ? Number(clean) : null;
};

/** Busca, tier, faixa de preço e "tem efeito"; no celular, numa folha. */
const Filters = ({
  filters,
  onChange,
  onClear,
  categories,
  shops,
  activeCount,
  visibleCount,
}: IProps) => {
  const handles = useCssHandles(ItemFiltersHandles);
  const [sheet, setSheet] = useState(false);

  const toggleTier = (tier: string) =>
    onChange({
      tiers: filters.tiers.includes(tier)
        ? filters.tiers.filter((t) => t !== tier)
        : [...filters.tiers, tier],
    });

  const tierPick = (
    <div className={handles.itemTierPick} role="group" aria-label="Tier">
      {TIERS.map((tier) => (
        <button
          key={tier}
          type="button"
          className={handles.itemTierButton}
          aria-pressed={filters.tiers.includes(tier)}
          onClick={() => toggleTier(tier)}
        >
          {tier}
        </button>
      ))}
    </div>
  );

  const price = (
    <div className={handles.itemPrice}>
      <input
        inputMode="numeric"
        placeholder="de"
        aria-label="Preço mínimo"
        value={filters.priceMin ?? ''}
        onChange={(e) => onChange({ priceMin: digits(e.target.value) })}
      />
      <span aria-hidden="true">–</span>
      <input
        inputMode="numeric"
        placeholder="até"
        aria-label="Preço máximo"
        value={filters.priceMax ?? ''}
        onChange={(e) => onChange({ priceMax: digits(e.target.value) })}
      />
    </div>
  );

  const hasEffect = (
    <label className={handles.itemCheck}>
      <input
        type="checkbox"
        checked={filters.hasEffect}
        onChange={(e) => onChange({ hasEffect: e.target.checked })}
      />
      Tem efeito
    </label>
  );

  return (
    <div className={handles.itemTools}>
      <ItemSearch
        label="Buscar item"
        placeholder="Buscar por nome, efeito, dano…"
        value={filters.query}
        onChange={(query) => onChange({ query })}
      />

      <div className={handles.itemToolsDesktop}>
        <div className={handles.itemToolGroup}>
          <span className={handles.itemToolLabel}>Tier</span>
          {tierPick}
        </div>
        <div className={handles.itemToolGroup}>
          <span className={handles.itemToolLabel}>Preço</span>
          {price}
        </div>
        {hasEffect}
      </div>

      <ItemButton
        className={handles.itemSheetButton}
        icon={<FilterIcon />}
        onClick={() => setSheet(true)}
      >
        Filtros{activeCount ? ` (${activeCount})` : ''}
      </ItemButton>

      {sheet && (
        <Modal isOpen onClose={() => setSheet(false)} title="Filtros">
          <div className={handles.itemSheetBody}>
            <ItemField label="Categoria" htmlFor="item-sheet-category">
              <select
                id="item-sheet-category"
                value={filters.category ?? ''}
                onChange={(e) => onChange({ category: e.target.value || null })}
              >
                <option value="">Todas</option>
                {shops.map((s) => {
                  const list = categories.filter(
                    (c) => shopIdOf(c, shops) === s.id
                  );
                  return list.length ? (
                    <optgroup key={s.id} label={s.name}>
                      {list.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </select>
            </ItemField>
            <ItemField label="Tier">{tierPick}</ItemField>
            <ItemField label="Preço (Gil)">{price}</ItemField>
            {hasEffect}
            <div className={handles.itemSheetActions}>
              <ItemButton onClick={onClear}>Limpar</ItemButton>
              <ItemButton variant="primary" onClick={() => setSheet(false)}>
                Ver {visibleCount} {visibleCount === 1 ? 'item' : 'itens'}
              </ItemButton>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Filters;
