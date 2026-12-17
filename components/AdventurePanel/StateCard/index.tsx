'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../../Icons';
import StateCardHandles from './handles';

interface IProps {
  title: string;
  text?: string;
  /** Muted line under the actions. */
  hint?: ReactNode;
  /** Error line (announced to screen readers). */
  error?: string;
  /** Boxed variant, for use inside the body instead of filling the panel. */
  inline?: boolean;
  children?: ReactNode;
}

/** Centered message of the panel: not started, empty group, load error. */
const StateCard = ({ title, text, hint, error, inline, children }: IProps) => {
  const handles = useCssHandles(StateCardHandles);
  return (
    <div
      className={`${handles.adventureState}${
        inline ? ` ${applyModifiers(handles.adventureState, 'inline')}` : ''
      }`}
    >
      <span className={handles.adventureStateOrnament} aria-hidden="true">
        ◆
      </span>
      <h2 className={handles.adventureStateTitle}>{title}</h2>
      {text && <p className={handles.adventureStateText}>{text}</p>}
      {error && (
        <p className={handles.adventureStateError} role="alert">
          <AlertIcon />
          {error}
        </p>
      )}
      {children}
      {hint && <span className={handles.adventureStateHint}>{hint}</span>}
    </div>
  );
};

export default StateCard;
