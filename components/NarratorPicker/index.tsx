'use client';

import { useId, useRef, useState } from 'react';
import type { INarratorOption } from '@/lib/adventureAdminClient';
import { roleLabel } from '@/lib/roles';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { SearchIcon } from '../Icons';
import NarratorAvatar from '../NarratorAvatar';
import NarratorPickerHandles from './handles';
import '@/styles/components/narratorPicker.scss';

interface IProps {
  narrators: INarratorOption[];
  /** `forumUserId` of the chosen narrator, or null. */
  value: number | null;
  onChange: (forumUserId: number) => void;
  /** Id of the element that labels the field. */
  labelledBy?: string;
  /** Id of the element with the error / help text. */
  describedBy?: string;
  invalid?: boolean;
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * Combobox of the users who can narrate. Those without a linked forum account
 * are listed but cannot be chosen (an adventure needs the forum id).
 */
const NarratorPicker = ({
  narrators,
  value,
  onChange,
  labelledBy,
  describedBy,
  invalid = false,
}: IProps) => {
  const handles = useCssHandles(NarratorPickerHandles);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(-1);

  const selected =
    value === null ? undefined : narrators.find((n) => n.forumUserId === value);
  const needle = normalize(query.trim());
  const options = narrators.filter(
    (n) => !needle || normalize(n.username).includes(needle)
  );

  const pick = (option: INarratorOption) => {
    if (option.forumUserId === null) return;
    onChange(option.forumUserId);
    setQuery('');
    setOpen(false);
    setEditing(false);
    setActive(-1);
  };

  const move = (step: 1 | -1) => {
    const enabled = options
      .map((option, index) => (option.linked ? index : -1))
      .filter((index) => index >= 0);
    if (!enabled.length) return;
    const at = enabled.indexOf(active);
    const next =
      at === -1
        ? enabled[step === 1 ? 0 : enabled.length - 1]
        : enabled[(at + step + enabled.length) % enabled.length];
    setActive(next);
    setOpen(true);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === 'Escape' && open) {
      // Closes only the list: the Esc must not reach the modal around it.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  if (selected && !editing) {
    return (
      <div
        className={`${handles.narratorPicker} ${handles.narratorPickerSelected}${
          invalid
            ? ` ${applyModifiers(handles.narratorPickerSelected, 'invalid')}`
            : ''
        }`}
      >
        <span className={handles.narratorPickerWho}>
          <NarratorAvatar name={selected.username} />
          <span>
            <span className={handles.narratorPickerName}>
              {selected.username}
            </span>
            <span className={handles.narratorPickerMeta}>
              {roleLabel(selected.role)} · fórum #{selected.forumUserId}
            </span>
          </span>
        </span>
        <button
          type="button"
          className={handles.narratorPickerChange}
          onClick={() => {
            setEditing(true);
            setOpen(true);
            // The input mounts on this render: focus it right after.
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        >
          Trocar
        </button>
      </div>
    );
  }

  return (
    <div
      className={handles.narratorPicker}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          if (selected) setEditing(false);
        }
      }}
    >
      <div className={handles.narratorPickerField}>
        <SearchIcon className={handles.narratorPickerSearchIcon} />
        <input
          ref={inputRef}
          className={`${handles.narratorPickerInput}${
            invalid
              ? ` ${applyModifiers(handles.narratorPickerInput, 'invalid')}`
              : ''
          }`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && active >= 0 ? `${baseId}-opt-${active}` : undefined
          }
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          placeholder="Buscar narrador ou administrador"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Narradores"
          className={handles.narratorPickerList}
        >
          {options.length === 0 && (
            <li className={handles.narratorPickerEmpty}>
              Ninguém com “{query.trim()}” entre narradores e administradores.
            </li>
          )}
          {options.map((option, index) => (
            <li
              key={option.forumUserId ?? `local-${option.username}`}
              id={`${baseId}-opt-${index}`}
              role="option"
              aria-selected={option.forumUserId === value}
              aria-disabled={!option.linked || undefined}
              className={`${handles.narratorPickerOption}${
                index === active
                  ? ` ${applyModifiers(handles.narratorPickerOption, 'active')}`
                  : ''
              }`}
              // Keeps the focus in the input, so the blur above does not close
              // the list before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(option)}
            >
              <NarratorAvatar name={option.username} />
              <span className={handles.narratorPickerOptionText}>
                {option.username}
                {!option.linked && (
                  <span className={handles.narratorPickerOptionNote}>
                    sem conta do fórum ligada
                  </span>
                )}
              </span>
              <span className={handles.narratorPickerOptionRole}>
                {roleLabel(option.role)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default NarratorPicker;
