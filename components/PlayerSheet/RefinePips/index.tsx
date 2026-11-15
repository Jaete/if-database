'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MAX_REFINE } from '@/lib/sheetItems';
import { onRadioGroupKeyDown, rovingTabIndex } from '../radioGroup';
import RefinePipsHandles from './handles';

interface IProps {
  value: number;
  onChange: (next: number) => void;
  /** `id` do texto que nomeia o grupo ("Refino desta cópia"). */
  labelledBy: string;
}

const LEVELS = Array.from({ length: MAX_REFINE }, (_, i) => i + 1);

/** O refino de +0 a +9 como losangos: um grupo de rádio, escolha única. */
const RefinePips = ({ value, onChange, labelledBy }: IProps) => {
  const handles = useCssHandles(RefinePipsHandles);

  return (
    <span className={handles.sheetRefine}>
      <span
        className={handles.sheetRefinePips}
        role="radiogroup"
        aria-labelledby={labelledBy}
        onKeyDown={onRadioGroupKeyDown}
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === 0}
          tabIndex={rovingTabIndex(value === 0, true, 0)}
          className={handles.sheetRefineZero}
          onClick={() => onChange(0)}
        >
          +0
        </button>
        {LEVELS.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            tabIndex={rovingTabIndex(n === value, true, n)}
            aria-label={`+${n}`}
            className={`${handles.sheetRefinePip}${
              n <= value
                ? ` ${applyModifiers(handles.sheetRefinePip, 'on')}`
                : ''
            }`}
            onClick={() => onChange(n)}
          >
            <i />
          </button>
        ))}
      </span>
      <span className={handles.sheetRefineValue} aria-hidden="true">
        +{value}
      </span>
    </span>
  );
};

export default RefinePips;
