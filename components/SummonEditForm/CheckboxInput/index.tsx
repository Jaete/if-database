'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import CheckboxInputHandles from './handles';

interface IProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const CheckboxInput = ({ label, checked, onChange }: IProps) => {
  const handles = useCssHandles(CheckboxInputHandles);
  return (
    <label className={handles.smfCheck}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
};

export default CheckboxInput;
