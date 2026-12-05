'use client';

import { useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import { MinusIcon, PlusIcon } from '../Icons';
import StepperFieldHandles from './handles';
import '@/styles/components/stepperField.scss';

interface IProps {
  id: string;
  label: string;
  value: number;
  /** Recebe sempre um número dentro de `min` e `max`. */
  onChange: (next: number) => void;
  min: number;
  max: number;
  hint?: string;
  error?: string | null;
  /** Desligado: o valor fica guardado, mas não se mexe nele. */
  disabled?: boolean;
}

/** Número inteiro com − e +; digitar vale ao sair do campo. */
const StepperField = ({
  id,
  label,
  value,
  onChange,
  min,
  max,
  hint,
  error,
  disabled,
}: IProps) => {
  const handles = useCssHandles(StepperFieldHandles);
  // What is being typed; `null` shows the stored value.
  const [typing, setTyping] = useState<string | null>(null);

  const commit = (n: number) => {
    onChange(Math.min(max, Math.max(min, Math.round(n))));
    setTyping(null);
  };

  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <span
        className={`${handles.stepperField}${
          disabled ? ` ${applyModifiers(handles.stepperField, 'disabled')}` : ''
        }`}
      >
        <button
          type="button"
          className={handles.stepperFieldButton}
          aria-label="Menos um"
          disabled={disabled || value <= min}
          onClick={() => commit(value - 1)}
        >
          <MinusIcon />
        </button>
        <input
          id={id}
          className={handles.stepperFieldInput}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={typing ?? String(value)}
          {...fieldAria(id, { hasHint: !!hint, error })}
          onChange={(event) => setTyping(event.target.value.replace(/\D/g, ''))}
          onBlur={() => {
            if (typing !== null) commit(typing === '' ? min : Number(typing));
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(typing === null || typing === '' ? value : Number(typing));
            }
          }}
        />
        <button
          type="button"
          className={handles.stepperFieldButton}
          aria-label="Mais um"
          disabled={disabled || value >= max}
          onClick={() => commit(value + 1)}
        >
          <PlusIcon />
        </button>
      </span>
    </FieldFrame>
  );
};

export default StepperField;
