'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import FinishMessageHandles from './handles';

interface IProps {
  title: string;
  text: string;
  children?: ReactNode;
}

/** Centered message of the finish screen: no permission, not started, error. */
const FinishMessage = ({ title, text, children }: IProps) => {
  const handles = useCssHandles(FinishMessageHandles);
  return (
    <div className={handles.adventureFinishMsg}>
      <span className={handles.adventureFinishMsgOrnament} aria-hidden="true">
        ◆
      </span>
      <h2 className={handles.adventureFinishMsgTitle}>{title}</h2>
      <p className={handles.adventureFinishMsgText}>{text}</p>
      {children}
    </div>
  );
};

export default FinishMessage;
