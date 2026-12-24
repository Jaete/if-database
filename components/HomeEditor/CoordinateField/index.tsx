'use client';

import { useState } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';
import CoordinateFieldHandles from './handles';

interface IProps {
  axis: 'X' | 'Y';
  /** Accessible name, e.g. "X de Mundo". */
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}

/** Numeric position; half-typed values are kept until they are valid. */
const CoordinateField = ({
  axis,
  label,
  value,
  min,
  max,
  onChange,
}: IProps) => {
  const handles = useCssHandles(CoordinateFieldHandles);
  const [typed, setTyped] = useState<string | null>(null);

  const handleChange = (text: string) => {
    setTyped(text);
    const next = Number(text);
    if (text.trim() && next >= min && next <= max) {
      onChange(Math.round(next * 10) / 10);
    }
  };

  return (
    <label className={handles.homeEditorCoordinate}>
      <span aria-hidden="true">{axis}</span>
      <input
        className={handles.homeEditorCoordinateInput}
        type="number"
        inputMode="decimal"
        step={0.5}
        min={min}
        max={max}
        aria-label={label}
        value={typed ?? value}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={() => setTyped(null)}
      />
    </label>
  );
};

export default CoordinateField;
