'use client';

import type { KeyboardEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { SearchIcon } from '../Icons';
import ItemSearchHandles from './handles';
import '@/styles/components/itemSearch.scss';

interface IProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** For a result list under the box (keyboard choice, open on focus). */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onFocus?: () => void;
  expanded?: boolean;
  disabled?: boolean;
}

/** Caixa de busca com a lupa. */
const ItemSearch = ({
  label,
  placeholder,
  value,
  onChange,
  onKeyDown,
  onFocus,
  expanded,
  disabled,
}: IProps) => {
  const handles = useCssHandles(ItemSearchHandles);
  return (
    <label className={handles.itemSearch}>
      <span className={handles.itemSearchHidden}>{label}</span>
      <SearchIcon aria-hidden="true" />
      <input
        type="search"
        placeholder={placeholder}
        autoComplete="off"
        value={value}
        disabled={disabled}
        role={expanded === undefined ? undefined : 'combobox'}
        aria-expanded={expanded}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
};

export default ItemSearch;
