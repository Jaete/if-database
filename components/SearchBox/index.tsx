'use client';

import type { Ref } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon, SearchIcon } from '../Icons';
import SearchBoxHandles from './handles';
import '@/styles/components/searchBox.scss';

interface IProps {
  value: string;
  onChange: (next: string) => void;
  label: string;
  placeholder: string;
  /** Key hint shown while empty. */
  shortcut?: string;
  ref?: Ref<HTMLInputElement>;
}

const SearchBox = ({
  value,
  onChange,
  label,
  placeholder,
  shortcut,
  ref,
}: IProps) => {
  const handles = useCssHandles(SearchBoxHandles);

  return (
    <span className={handles.searchBox}>
      <SearchIcon />
      <input
        ref={ref}
        type="search"
        className={handles.searchBoxInput}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
      />
      {value ? (
        <button
          type="button"
          className={handles.searchBoxClear}
          onClick={() => onChange('')}
          aria-label="Limpar busca"
        >
          <CloseIcon />
        </button>
      ) : (
        shortcut && (
          <kbd className={handles.searchBoxKey} aria-hidden="true">
            {shortcut}
          </kbd>
        )
      )}
    </span>
  );
};

export default SearchBox;
