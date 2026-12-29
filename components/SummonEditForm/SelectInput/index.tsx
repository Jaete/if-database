'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import SelectInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (next: string) => void;
  disabled?: boolean;
}

const SelectInput = ({
  label,
  path,
  value,
  options,
  onChange,
  disabled,
}: IProps) => {
  const handles = useCssHandles(SelectInputHandles);
  return (
    <FieldFrame label={label} path={path}>
      {(aria) => (
        <select
          {...aria}
          className={handles.smfControl}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map(([option, text]) => (
            <option key={option} value={option}>
              {text}
            </option>
          ))}
        </select>
      )}
    </FieldFrame>
  );
};

export default SelectInput;
