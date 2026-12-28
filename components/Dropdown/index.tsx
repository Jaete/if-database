'use client';

import { useId } from 'react';
import Image from 'next/image';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useDropdown, type IDropdownOption } from './useDropdown';
import { CheckIcon, ChevronDownIcon, CloseIcon, SearchIcon } from '../Icons';
import DropdownHandles from './handles';
import '@/styles/components/dropdown.scss';

interface IProps {
  label: string;
  value: string;
  options: readonly IDropdownOption[];
  onChange: (next: string) => void;
  /** Turns on the search field, with this name. */
  searchLabel?: string;
  /** Shows the label above the trigger (otherwise only to screen readers). */
  showLabel?: boolean;
  /** Panel as wide as the field and no taller than about five options. */
  fit?: boolean;
}

/** Custom select: popover on desktop, bottom sheet on the phone. */
const Dropdown = ({
  label,
  value,
  options,
  onChange,
  searchLabel,
  showLabel,
  fit,
}: IProps) => {
  const handles = useCssHandles(DropdownHandles);
  const id = useId();
  const sheet = useMediaQuery('(max-width: 640px)');
  const {
    open,
    query,
    search,
    list,
    active,
    setActive,
    show,
    close,
    pick,
    triggerRef,
    panelRef,
    onPanelKeyDown,
    onTriggerKeyDown,
  } = useDropdown(options, value, onChange, sheet, fit);

  const current = options.find((o) => o.value === value) ?? options[0];
  const activeId = list[active] ? `${id}-${active}` : undefined;

  return (
    <div className={handles.dropdown} data-dd-open={open ? '' : undefined}>
      <span
        id={`${id}-label`}
        className={`${handles.dropdownValue}${
          showLabel
            ? ` ${applyModifiers(handles.dropdownValue, 'label')}`
            : ` ${applyModifiers(handles.dropdownValue, 'sr')}`
        }`}
      >
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        className={`${handles.dropdownTrigger}${
          current?.value
            ? ''
            : ` ${applyModifiers(handles.dropdownTrigger, 'off')}`
        }`}
        aria-haspopup={sheet ? 'dialog' : 'listbox'}
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? close(true) : show())}
        onKeyDown={onTriggerKeyDown}
      >
        {current?.image && (
          <Image
            className={handles.dropdownThumb}
            src={current.image}
            alt=""
            width={48}
            height={27}
            unoptimized
          />
        )}
        {current?.mark && (
          <span className={handles.dropdownGlyph} aria-hidden="true">
            {current.mark}
          </span>
        )}
        <span id={`${id}-value`} className={handles.dropdownValue}>
          {current?.label}
        </span>
        <ChevronDownIcon />
      </button>

      {open && (
        <>
          {sheet && (
            <div
              className={handles.dropdownVeil}
              onClick={() => close(true)}
              aria-hidden="true"
            />
          )}
          <div
            ref={panelRef}
            className={`${handles.dropdownPanel}${
              sheet ? ` ${applyModifiers(handles.dropdownPanel, 'sheet')}` : ''
            }${fit ? ` ${applyModifiers(handles.dropdownPanel, 'fit')}` : ''}`}
            onKeyDown={onPanelKeyDown}
            {...(sheet && {
              role: 'dialog',
              'aria-modal': true,
              'aria-label': label,
              tabIndex: -1,
            })}
          >
            {sheet && (
              <div className={handles.dropdownHead}>
                <span>{label}</span>
                <button
                  type="button"
                  className={handles.dropdownClose}
                  onClick={() => close(true)}
                  aria-label="Fechar"
                >
                  <CloseIcon />
                </button>
              </div>
            )}
            {searchLabel && (
              <span className={handles.dropdownSearch}>
                <SearchIcon />
                <input
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={`${id}-list`}
                  aria-autocomplete="list"
                  aria-activedescendant={activeId}
                  aria-label={searchLabel}
                  placeholder={searchLabel}
                  autoComplete="off"
                  value={query}
                  onChange={(event) => search(event.target.value)}
                />
              </span>
            )}
            <ul
              id={`${id}-list`}
              className={handles.dropdownList}
              role="listbox"
              tabIndex={sheet ? 0 : -1}
              aria-label={label}
              aria-activedescendant={activeId}
            >
              {list.map((option, i) => (
                <li
                  key={option.value}
                  id={`${id}-${i}`}
                  role="option"
                  className={handles.dropdownOption}
                  aria-selected={option.value === value}
                  aria-disabled={option.disabled || undefined}
                  data-active={i === active ? '' : undefined}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => pick(option)}
                >
                  <span className={handles.dropdownMark}>
                    {option.value === value && <CheckIcon />}
                  </span>
                  {option.image && (
                    <Image
                      className={handles.dropdownThumb}
                      src={option.image}
                      alt=""
                      width={56}
                      height={32}
                      unoptimized
                    />
                  )}
                  {option.mark && (
                    <span className={handles.dropdownGlyph} aria-hidden="true">
                      {option.mark}
                    </span>
                  )}
                  <span className={handles.dropdownText}>
                    {option.label}
                    {option.reason && (
                      <small className={handles.dropdownHint}>
                        {option.reason}
                      </small>
                    )}
                    {option.hint && (
                      <small className={handles.dropdownHint}>
                        {option.hint}
                      </small>
                    )}
                  </span>
                  {option.count !== undefined && (
                    <i className={handles.dropdownCount}>{option.count}</i>
                  )}
                </li>
              ))}
            </ul>
            {!list.length && (
              <p className={handles.dropdownEmpty} role="status">
                Nenhuma opção com esse nome.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default Dropdown;
