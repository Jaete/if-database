'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import FinishMessageHandles from './handles';
import '@/styles/components/finishMessage.scss';

interface IProps {
  title: string;
  text: string;
  children?: ReactNode;
}

/** Centered message of the adventure screens: no permission, not started, error. */
const FinishMessage = ({ title, text, children }: IProps) => {
  const handles = useCssHandles(FinishMessageHandles);
  return (
    <div className={handles.finishMessage}>
      <span className={handles.finishMessageOrnament} aria-hidden="true">
        ◆
      </span>
      <h2 className={handles.finishMessageTitle}>{title}</h2>
      <p className={handles.finishMessageText}>{text}</p>
      {children}
    </div>
  );
};

export default FinishMessage;
