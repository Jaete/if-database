'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { FileLinesIcon } from '../../Icons';
import RaceDocFileRowHandles from './handles';

interface IProps {
  name: string;
  /** "21 KB · 412 linhas". */
  meta: string;
  /** Paints the row as refused. */
  invalid?: boolean;
  children?: ReactNode;
}

/** The document being read: name, size and the actions that fit the moment. */
const FileRow = ({ name, meta, invalid, children }: IProps) => {
  const handles = useCssHandles(RaceDocFileRowHandles);
  return (
    <div
      className={`${handles.raceDocFile}${
        invalid ? ` ${applyModifiers(handles.raceDocFile, 'invalid')}` : ''
      }`}
    >
      <FileLinesIcon />
      <div className={handles.raceDocFileName}>
        <strong title={name}>{name}</strong>
        <span>{meta}</span>
      </div>
      {children && <div className={handles.raceDocFileActs}>{children}</div>}
    </div>
  );
};

export default FileRow;
