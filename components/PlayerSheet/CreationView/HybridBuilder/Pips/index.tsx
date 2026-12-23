'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import HybridBuilderHandles from '../handles';

interface IProps {
  on: number;
  total: number;
  large?: boolean;
}

const Pips = ({ on, total, large }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  return (
    <span
      className={`${handles.crMixPips}${
        large ? ` ${applyModifiers(handles.crMixPips, 'large')}` : ''
      }`}
      aria-hidden="true"
    >
      {Array.from({ length: total }, (_, i) => (
        <i
          key={i}
          className={`${handles.crMixPip}${
            i < on ? ` ${applyModifiers(handles.crMixPip, 'on')}` : ''
          }`}
        />
      ))}
    </span>
  );
};

export default Pips;
