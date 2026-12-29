'use client';

import { useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { fold } from '@/lib/raceDoc/text';
import TextInput from '../TextInput';
import type { IItemName } from '../useItemNames';
import ItemNameHandles from './handles';

interface IProps {
  label: string;
  path: string;
  name: string;
  itemSlug: string | undefined;
  items: IItemName[];
  onChange: (name: string, itemSlug: string | undefined) => void;
}

const HITS = 4;

/** A free name that suggests the item catalog; linking is optional. */
const ItemName = ({ label, path, name, itemSlug, items, onChange }: IProps) => {
  const handles = useCssHandles(ItemNameHandles);
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hits =
    focused && !itemSlug && name.trim().length > 1
      ? items.filter((i) => fold(i.name).includes(fold(name))).slice(0, HITS)
      : [];

  return (
    <div
      ref={box}
      className={handles.smfItemName}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <TextInput
        label={label}
        path={path}
        value={name}
        // Writing another name undoes the link.
        onChange={(next) => onChange(next, undefined)}
      />
      {hits.length > 0 && (
        <ul className={handles.smfItemHits} aria-label="Itens do catálogo">
          <li className={handles.smfItemHint}>Ligar a um item do catálogo</li>
          {hits.map((item) => (
            <li key={item.slug}>
              <button
                type="button"
                // The field keeps the focus, so the list does not leave first.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(item.name, item.slug);
                  box.current?.querySelector('input')?.focus();
                }}
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={handles.smfItemRow}>
        {itemSlug ? (
          <>
            <span className={handles.smfItemTag}>Item do catálogo</span>
            <button
              type="button"
              className={handles.smfItemUnlink}
              aria-label={`Desligar ${name} do catálogo`}
              onClick={() => onChange(name, undefined)}
            >
              Desligar
            </button>
          </>
        ) : (
          name && <span className={handles.smfItemTag}>Só texto</span>
        )}
      </div>
    </div>
  );
};

export default ItemName;
