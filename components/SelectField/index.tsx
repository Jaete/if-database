'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import SelectFieldHandles from './handles';

interface IProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: readonly { value: string; label: string }[];
  optional?: boolean;
  hint?: string;
  error?: string | null;
}

/** Seletor nativo do painel, com o mesmo quadro dos campos de texto. */
const SelectField = ({
  id,
  label,
  value,
  onChange,
  options,
  optional,
  hint,
  error,
}: IProps) => {
  const handles = useCssHandles(SelectFieldHandles);

  return (
    <FieldFrame
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
    >
      <select
        id={id}
        className={handles.selectFieldInput}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...fieldAria(id, { hasHint: !!hint, error })}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
};

export default SelectField;
