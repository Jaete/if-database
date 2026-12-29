'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { readSigned } from '../draft';
import FieldFrame from '../FieldFrame';
import SignedInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
}

/** A whole number from -99 to 99; a lone sign is still being written. */
const SignedInput = ({ label, path, value, onChange }: IProps) => {
  const handles = useCssHandles(SignedInputHandles);
  const [typed, setTyped] = useState(() => ({
    value,
    text: value === undefined ? '' : String(value),
  }));
  // A value that came from elsewhere replaces what was typed.
  if (typed.value !== value) {
    setTyped({ value, text: value === undefined ? '' : String(value) });
  }
  return (
    <FieldFrame label={label} path={path}>
      {(aria) => (
        <input
          {...aria}
          type="text"
          // The numeric keypad of some phones has no minus sign.
          inputMode="text"
          className={handles.smfControl}
          value={typed.text}
          onChange={(e) => {
            const next = readSigned(e.target.value);
            if (!next) return;
            setTyped(next);
            onChange(next.value);
          }}
        />
      )}
    </FieldFrame>
  );
};

export default SignedInput;
