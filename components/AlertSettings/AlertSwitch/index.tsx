'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import AlertSwitchHandles from './handles';

interface IProps {
  checked: boolean;
  labelledBy: string;
  disabled?: boolean;
  onToggle: () => void;
}

const AlertSwitch = ({ checked, labelledBy, disabled, onToggle }: IProps) => {
  const handles = useCssHandles(AlertSwitchHandles);
  return (
    <button
      type="button"
      role="switch"
      className={handles.avSwitch}
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={onToggle}
    />
  );
};

export default AlertSwitch;
