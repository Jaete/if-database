'use client';

import type { KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import SegmentedHandles from './handles';
import '@/styles/components/segmented.scss';

interface IProps {
  label: string;
  value: string;
  options: readonly {
    value: string;
    label: string;
    count?: number;
    /** Small text after the label. */
    note?: string;
  }[];
  onChange: (next: string) => void;
  /** `tabs`: underlined row that scrolls; `boxed`: segmented control. */
  variant?: 'boxed' | 'tabs';
}

/** Single choice as a radio group; the arrows move and choose. */
const Segmented = ({
  label,
  value,
  options,
  onChange,
  variant = 'boxed',
}: IProps) => {
  const handles = useCssHandles(SegmentedHandles);
  const hasValue = options.some((o) => o.value === value);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    );
    const i = buttons.indexOf(event.target as HTMLButtonElement);
    const next = {
      ArrowRight: i + 1,
      ArrowDown: i + 1,
      ArrowLeft: i - 1,
      ArrowUp: i - 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = buttons[(next + buttons.length) % buttons.length];
    target.focus();
    target.click();
  };

  return (
    <div
      className={`${handles.segmented} ${applyModifiers(handles.segmented, variant)}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {options.map((option, i) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            className={handles.segmentedOption}
            aria-checked={checked}
            tabIndex={checked || (!hasValue && i === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count !== undefined && (
              <small className={handles.segmentedCount}>{option.count}</small>
            )}
            {option.note && (
              <small className={handles.segmentedCount}>{option.note}</small>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default Segmented;
