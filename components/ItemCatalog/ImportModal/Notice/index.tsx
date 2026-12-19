'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon, InfoIcon } from '../../../Icons';
import ItemImportNoticeHandles from './handles';

interface IProps {
  // `warn`: atenção; `err`: algo não vai acontecer; `info`: só informa.
  tone?: 'warn' | 'err' | 'info';
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** Faixa de aviso do modal de importação: título, texto e ações. */
const Notice = ({ tone = 'warn', title, children, actions }: IProps) => {
  const handles = useCssHandles(ItemImportNoticeHandles);
  return (
    <div
      className={`${handles.itemImpNote} ${applyModifiers(handles.itemImpNote, tone)}`}
      role={tone === 'info' ? 'status' : 'alert'}
    >
      {tone === 'info' ? (
        <InfoIcon aria-hidden="true" />
      ) : (
        <AlertIcon aria-hidden="true" />
      )}
      <div>
        <h5>{title}</h5>
        {children}
        {actions && <div className={handles.itemImpNoteActs}>{actions}</div>}
      </div>
    </div>
  );
};

export default Notice;
