'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import CellHandles from './handles';

interface IProps {
  label: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
}

/** An integer as typed; a lone sign is still being written. */
const Cell = ({ label, value, onChange }: IProps) => {
  const handles = useCssHandles(CellHandles);
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <label className={handles.smfTestCell}>
      {label}
      <input
        inputMode="numeric"
        value={text}
        onChange={(e) => {
          const next = e.target.value.replace('−', '-');
          if (!/^-?\d{0,3}$/.test(next)) return;
          setText(next);
          onChange(next === '' || next === '-' ? undefined : Number(next));
        }}
      />
    </label>
  );
};

export default Cell;
