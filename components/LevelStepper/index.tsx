'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { MinusIcon, PlusIcon } from '../Icons';
import LevelStepperHandles from './handles';
import '@/styles/components/levelStepper.scss';

interface IProps {
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}

const LevelStepper = ({ value, min, max, onChange }: IProps) => {
  const handles = useCssHandles(LevelStepperHandles);

  return (
    <div className={handles.levelStepper} role="group" aria-label="Nível">
      <button
        type="button"
        className={handles.levelStepperButton}
        aria-label="Diminuir nível"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <MinusIcon />
      </button>
      <output className={handles.levelStepperValue} aria-live="polite">
        Nível <b>{value}</b>
      </output>
      <button
        type="button"
        className={handles.levelStepperButton}
        aria-label="Aumentar nível"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon />
      </button>
    </div>
  );
};

export default LevelStepper;
