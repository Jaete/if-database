'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceDocPillHandles from './handles';

interface IProps {
  tone?: 'ok' | 'info' | 'err' | 'warn' | 'acc' | 'dash';
  icon?: ReactNode;
  children: ReactNode;
}

/** Short status seal (new, replaces, refused, converted...). */
const Pill = ({ tone, icon, children }: IProps) => {
  const handles = useCssHandles(RaceDocPillHandles);
  return (
    <span
      className={
        tone
          ? `${handles.raceDocPill} ${applyModifiers(handles.raceDocPill, tone)}`
          : handles.raceDocPill
      }
    >
      {icon}
      {children}
    </span>
  );
};

export default Pill;
