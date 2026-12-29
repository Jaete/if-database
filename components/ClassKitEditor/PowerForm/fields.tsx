'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import PowerFormHandles from './handles';

/** How many times: − number +, from 1. */
export const Times = ({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) => {
  const handles = useCssHandles(PowerFormHandles);
  return (
    <div className={`${handles.kpfField} ${handles.kpfTimes}`}>
      <span>Vezes</span>
      <span className={handles.kpfStepper} role="group" aria-label="Vezes">
        <button
          type="button"
          aria-label="Menos uma vez"
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output>{value}</output>
        <button
          type="button"
          aria-label="Mais uma vez"
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </span>
    </div>
  );
};
