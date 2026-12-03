'use client';

import type { KeyboardEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import TextFieldHandles from './handles';

interface IProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** Mostra o contador "n/máx"; não impede de passar do limite. */
  max?: number;
  multiline?: boolean;
  rows?: number;
  optional?: boolean;
  hint?: string;
  error?: string | null;
  placeholder?: string;
  inputMode?: 'text' | 'numeric';
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** Campo de texto do painel: rótulo, dica, contador e erro inline. */
const TextField = ({
  id,
  label,
  value,
  onChange,
  max,
  multiline,
  rows = 4,
  optional,
  hint,
  error,
  placeholder,
  inputMode,
  onBlur,
  onKeyDown,
}: IProps) => {
  const handles = useCssHandles(TextFieldHandles);
  // O servidor conta o texto aparado.
  const count = max ? { length: value.trim().length, max } : undefined;
  const control = {
    id,
    className: handles.textFieldInput,
    value,
    placeholder,
    onBlur,
    ...fieldAria(id, { hasHint: !!hint, error }),
  };

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
      count={count}
    >
      {multiline ? (
        <textarea
          {...control}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          {...control}
          type="text"
          inputMode={inputMode}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </FieldFrame>
  );
};

export default TextField;
