'use client';

import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_TONES } from '@/lib/portalLimits';
import FieldFrame from '../FieldFrame';
import { fieldAria, fieldLabelId } from '../FieldFrame/aria';
import TonePickerHandles from './handles';
import '@/styles/components/tonePicker.scss';

type Tone = (typeof PORTAL_TONES)[number];

interface IProps {
  id: string;
  label: string;
  /** `''` é o "automático" (só existe com `allowAuto`). */
  value: string;
  onChange: (next: string) => void;
  /** Mostra a opção "Automático" (campo opcional). */
  allowAuto?: boolean;
  error?: string | null;
  hint?: string;
}

const TONE_NAMES: Record<Tone, string> = {
  oxblood: 'Vinho',
  slate: 'Ardósia',
  forest: 'Floresta',
  steel: 'Aço',
  indigo: 'Índigo',
  rust: 'Ferrugem',
};

/** Escolha de um dos seis tons de card (grupo de rádios com setas). */
const TonePicker = ({
  id,
  label,
  value,
  onChange,
  allowAuto,
  error,
  hint,
}: IProps) => {
  const handles = useCssHandles(TonePickerHandles);
  const options: { key: string; name: string }[] = [
    ...(allowAuto ? [{ key: '', name: 'Automático' }] : []),
    ...PORTAL_TONES.map((tone) => ({ key: tone, name: TONE_NAMES[tone] })),
  ];
  // Sem valor válido (campo obrigatório vazio), o primeiro leva o Tab.
  const selected = options.some((option) => option.key === value)
    ? value
    : options[0].key;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.key === selected);
    const next = options[(index + step + options.length) % options.length];
    onChange(next.key);
    const radios =
      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
    radios[options.indexOf(next)]?.focus();
  };

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={allowAuto}
      hint={hint}
      error={error}
      labelFor={false}
    >
      <div
        className={handles.tonePicker}
        role="radiogroup"
        aria-labelledby={fieldLabelId(id)}
        {...fieldAria(id, { hasHint: !!hint, error })}
        onKeyDown={handleKeyDown}
      >
        {options.map((option) => {
          const checked = option.key === value;
          return (
            <button
              key={option.key || 'auto'}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={option.key === selected ? 0 : -1}
              className={`${handles.tonePickerOption}${
                checked
                  ? ` ${applyModifiers(handles.tonePickerOption, 'checked')}`
                  : ''
              }`}
              onClick={() => onChange(option.key)}
            >
              <span
                className={`${handles.tonePickerSwatch} ${applyModifiers(
                  handles.tonePickerSwatch,
                  option.key || 'auto'
                )}`}
                aria-hidden="true"
              />
              {option.name}
            </button>
          );
        })}
      </div>
    </FieldFrame>
  );
};

export default TonePicker;
