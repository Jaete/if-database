'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import NumberInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  placeholder?: string;
}

/** A whole number without sign. */
const NumberInput = ({ label, path, value, onChange, placeholder }: IProps) => {
  const handles = useCssHandles(NumberInputHandles);
  return (
    <FieldFrame label={label} path={path}>
      {(aria) => (
        <input
          {...aria}
          type="text"
          inputMode="numeric"
          className={handles.smfControl}
          value={value ?? ''}
          placeholder={placeholder}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
            onChange(digits ? Number(digits) : undefined);
          }}
        />
      )}
    </FieldFrame>
  );
};

export default NumberInput;
