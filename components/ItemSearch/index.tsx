'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { SearchIcon } from '../Icons';
import ItemSearchHandles from './handles';
import '@/styles/components/itemSearch.scss';

interface IProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

/** Caixa de busca com a lupa. */
const ItemSearch = ({ label, placeholder, value, onChange }: IProps) => {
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
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
};

export default ItemSearch;
