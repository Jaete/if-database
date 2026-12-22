'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, CheckIcon, InfoIcon } from '../../Icons';
import RaceDocNoticeHandles from './handles';

interface IProps {
  /** `err` and `warn` interrupt the reader; `info` and `ok` are polite. */
  tone?: 'warn' | 'err' | 'info' | 'ok';
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** Strip with a title, text and actions for what the import found. */
const Notice = ({ tone = 'warn', title, children, actions }: IProps) => {
  const handles = useCssHandles(RaceDocNoticeHandles);
  const Icon =
    tone === 'info' ? InfoIcon : tone === 'ok' ? CheckIcon : AlertIcon;
  return (
    <div
      className={`${handles.raceDocNote} ${applyModifiers(handles.raceDocNote, tone)}`}
      role={tone === 'err' || tone === 'warn' ? 'alert' : 'status'}
    >
      <Icon />
      <div className={handles.raceDocNoteBody}>
        <p className={handles.raceDocNoteTitle}>{title}</p>
        {children}
        {actions && <div className={handles.raceDocNoteActs}>{actions}</div>}
      </div>
    </div>
  );
};

export default Notice;
