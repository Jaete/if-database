'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ItemImportPillHandles from './handles';

export type PillTone = 'ok' | 'info' | 'err' | 'warn' | 'acc';

interface IProps {
  tone?: PillTone;
  icon?: ReactNode;
  children: ReactNode;
}

/** Selo curto de situação (novo, muda, protegido, bloqueada…). */
const Pill = ({ tone, icon, children }: IProps) => {
  const handles = useCssHandles(ItemImportPillHandles);
  return (
    <span
      className={
        tone
          ? `${handles.itemImpPill} ${applyModifiers(handles.itemImpPill, tone)}`
          : handles.itemImpPill
      }
    >
      {icon}
      {children}
    </span>
  );
};

export default Pill;
