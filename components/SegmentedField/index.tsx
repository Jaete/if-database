'use client';

import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria, fieldLabelId } from '../FieldFrame/aria';
import SegmentedFieldHandles from './handles';
import '@/styles/components/segmentedField.scss';

interface IProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: readonly { value: string; label: string }[];
  /** Id do grupo de campos que a escolha mostra. */
  controls?: string;
  hint?: string;
  error?: string | null;
  optional?: boolean;
}

/** Escolha entre até três opções, lado a lado (grupo de rádios com setas). */
const SegmentedField = ({
  id,
  label,
  value,
  onChange,
  options,
  controls,
  hint,
  error,
  optional,
}: IProps) => {
  const handles = useCssHandles(SegmentedFieldHandles);
  // Sem valor válido, a primeira opção leva o Tab.
  const selected = options.some((option) => option.value === value)
    ? value
    : options[0]?.value;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.value === selected);
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    event.currentTarget
      .querySelectorAll<HTMLElement>('[role="radio"]')
      [options.indexOf(next)]?.focus();
  };

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
      labelFor={false}
    >
      <div
        id={id}
        className={handles.segmentedField}
        role="radiogroup"
        aria-labelledby={fieldLabelId(id)}
        aria-controls={controls}
        {...fieldAria(id, { hasHint: !!hint, error })}
        onKeyDown={onKeyDown}
      >
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={option.value === selected ? 0 : -1}
              className={`${handles.segmentedFieldOption}${
                checked
                  ? ` ${applyModifiers(handles.segmentedFieldOption, 'checked')}`
                  : ''
              }`}
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </FieldFrame>
  );
};

export default SegmentedField;
