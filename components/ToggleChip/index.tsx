'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { CheckIcon } from '../Icons';
import ToggleChipHandles from './handles';
import '@/styles/components/toggleChip.scss';

interface IProps {
  label: string;
  pressed: boolean;
  onToggle: () => void;
}

const ToggleChip = ({ label, pressed, onToggle }: IProps) => {
  const handles = useCssHandles(ToggleChipHandles);

  return (
    <button
      type="button"
      className={handles.toggleChip}
      aria-pressed={pressed}
      onClick={onToggle}
    >
      {pressed && <CheckIcon />}
      {label}
    </button>
  );
};

export default ToggleChip;
