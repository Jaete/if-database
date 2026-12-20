'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { norm } from '@/lib/itemColumns';
import {
  SHOPS,
  shopIdOf,
  shopOf,
  type ICategoryView,
  type IShopView,
} from '@/lib/itemCatalog';
import { ChevronDownIcon } from '../../../Icons';
import CategoryPickerHandles from './handles';

interface IProps {
  categories: ICategoryView[];
  // Itens por categoria (pela chave), para a contagem ao lado do nome.
  counts: Record<string, number>;
  value: string | null;
  onChange: (key: string) => void;
  label: string;
  // Seções completas (fixas + customizadas); ausente = só as fixas.
  shops?: IShopView[];
  // Linha curta abaixo do seletor (ex.: "Categoria aberta no catálogo.").
  note?: string;
  // Texto do botão sem escolha.
  placeholder?: string;
}

/** Seletor de categoria agrupado por loja, com busca. */
const CategoryPicker = ({
  categories,
  counts,
  value,
  onChange,
  label,
  shops: shopsProp,
  note,
  placeholder = 'Escolher categoria',
}: IProps) => {
  const shops = shopsProp ?? SHOPS;
  const handles = useCssHandles(CategoryPickerHandles);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const labelId = useId();

  const current = categories.find((c) => c.key === value) ?? null;
  const needle = norm(query);
  const groups = shops
    .map((shop) => ({
      shop,
      items: categories
        .filter(
          (c) =>
            shopIdOf(c, shops) === shop.id &&
            (needle === '' || norm(c.name).includes(needle))
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    }))
    .filter((g) => g.items.length > 0);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const closeAndFocus = () => {
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const choose = (key: string) => {
    onChange(key);
    closeAndFocus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAndFocus();
      return;
    }
    const all = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []
    );
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      all[Math.min(at + 1, all.length - 1)]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (at <= 0) searchRef.current?.focus();
      else all[at - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className={handles.itemCsvPick} ref={rootRef}>
      <span className={handles.itemCsvPickLabel} id={labelId}>
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        className={handles.itemCsvPickBtn}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={labelId}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <b className={handles.itemCsvPickName}>
          {current ? current.name : placeholder}
        </b>
        {current && (
          <span className={handles.itemCsvPickMeta}>
            {shopOf(shopIdOf(current, shops), shops).label}
            {counts[current.key] !== undefined
              ? ` · ${counts[current.key]} ${counts[current.key] === 1 ? 'item' : 'itens'}`
              : ''}
          </span>
        )}
        <ChevronDownIcon aria-hidden="true" />
      </button>
      {note && <span className={handles.itemCsvPickNote}>{note}</span>}
      {open && (
        <div
          className={handles.itemCsvPickPop}
          role="presentation"
          onKeyDown={onKeyDown}
        >
          <div className={handles.itemCsvPickSearch}>
            <input
              ref={searchRef}
              type="search"
              value={query}
              placeholder="Buscar categoria"
              aria-label="Buscar categoria"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <ul
            ref={listRef}
            id={listId}
            className={handles.itemCsvPickList}
            role="listbox"
            aria-labelledby={labelId}
          >
            {groups.map(({ shop, items }) => (
              <li key={shop.id} role="presentation">
                <ul role="group" aria-label={shop.label}>
                  <li role="presentation" className={handles.itemCsvPickGroup}>
                    {shop.label}
                  </li>
                  {items.map((c) => (
                    <li
                      key={c.key}
                      role="option"
                      tabIndex={-1}
                      aria-selected={c.key === value}
                      className={handles.itemCsvPickOpt}
                      onClick={() => choose(c.key)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          choose(c.key);
                        }
                      }}
                    >
                      {c.name}
                      <small>{counts[c.key] ?? 0}</small>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            {groups.length === 0 && (
              <li role="presentation" className={handles.itemCsvPickEmpty}>
                Nenhuma categoria com esse nome.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

export default CategoryPicker;
