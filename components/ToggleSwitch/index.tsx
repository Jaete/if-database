'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import ToggleSwitchHandles from './handles';
import '@/styles/components/toggleSwitch.scss';

interface IProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Inline switch with the label after it (SwitchField is the form row). */
const ToggleSwitch = ({ label, checked, onChange }: IProps) => {
  const handles = useCssHandles(ToggleSwitchHandles);

  return (
    <label className={handles.toggleSwitch}>
      <input
        type="checkbox"
        role="switch"
        className={handles.toggleSwitchInput}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
};

export default ToggleSwitch;
