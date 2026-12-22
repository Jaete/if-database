'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import AdventureFrameHandles from './handles';
import '@/styles/components/adventureFrame.scss';

interface IProps {
  /** Screen name, bold on the bar ("Finalizar aventura", "Dar XP"). */
  title: string;
  /** Second line of the bar: the adventure and, where it applies, the post. */
  sub: string;
  children: ReactNode;
}

/**
 * The full-height frame of the adventure screens in the forum's modal: a bar
 * with the screen name (its right corner stays free for the forum's X) and the
 * content below it.
 */
const AdventureFrame = ({ title, sub, children }: IProps) => {
  const handles = useCssHandles(AdventureFrameHandles);
  return (
    <div className={handles.adventureFrame}>
      <div className={handles.adventureFrameBar}>
        <span className={handles.adventureFrameBarFor}>
          <b>{title}</b>
          <span>{sub}</span>
        </span>
        <span className={handles.adventureFrameBarEsc}>Esc fecha</span>
      </div>
      {children}
    </div>
  );
};

export default AdventureFrame;
