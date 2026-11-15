'use client';

import { useId, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IEffectView } from '@/lib/itemCatalog';
import { SCOPE_LABELS } from '@/lib/itemFormat';
import RefPickerHandles from './handles';

interface IProps {
  catalog: IEffectView[];
  value: string;
  onPick: (effect: IEffectView) => void;
  label: string;
}

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const MAX_OPTIONS = 8;

/** Busca no catálogo de efeitos com nome (281 no fórum) e escolhe um. */
const RefPicker = ({ catalog, value, onPick, label }: IProps) => {
  const handles = useCssHandles(RefPickerHandles);
  const listId = useId();
  // `null`: sem digitar, o campo mostra o efeito escolhido.
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const chosen = catalog.find((effect) => effect.key === value);

  const needle = fold(query ?? '').trim();
  const options = (
    needle
      ? catalog.filter((effect) => fold(effect.name).includes(needle))
      : catalog
  ).slice(0, MAX_OPTIONS);

  const pick = (effect: IEffectView) => {
    onPick(effect);
    setQuery(null);
    setOpen(false);
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      setQuery(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      // Fecha só a lista; o Escape não deve fechar o modal atrás.
      event.stopPropagation();
      setOpen(false);
    }
    if (event.key === 'Enter' && open && options[0]) {
      event.preventDefault();
      pick(options[0]);
    }
  };

  return (
    <div className={handles.itemFxCombo} onBlur={onBlur}>
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        placeholder={`Buscar em ${catalog.length} efeitos…`}
        value={query ?? chosen?.name ?? ''}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <div className={handles.itemFxComboList} id={listId} role="listbox">
          {options.length ? (
            options.map((effect) => (
              <button
                key={effect.key}
                type="button"
                role="option"
                aria-selected={effect.key === value}
                className={handles.itemFxComboOption}
                onClick={() => pick(effect)}
              >
                <b>{effect.name}</b>
                <span className={handles.itemFxComboScope}>
                  {SCOPE_LABELS[effect.scope]}
                </span>
              </button>
            ))
          ) : (
            <span className={handles.itemFxComboEmpty}>
              Nenhum efeito com esse nome.
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default RefPicker;
