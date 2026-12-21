'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceBadgeHandles from './handles';
import '@/styles/components/raceBadge.scss';

interface IProps {
  /**
   * own = da própria sub-raça · excl = exclusivo (preenchido) · inh = herdado ·
   * none = não tem · warn = regulamentação pendente · rep = substitui ·
   * off = fora da criação.
   */
  kind?: 'own' | 'excl' | 'inh' | 'none' | 'warn' | 'rep' | 'off';
  title?: string;
  children: ReactNode;
}

/** Selo curto em caixa alta: origem de um campo, estado de uma habilidade. */
const RaceBadge = ({ kind, title, children }: IProps) => {
  const handles = useCssHandles(RaceBadgeHandles);
  return (
    <span
      className={`${handles.raceBadge}${
        kind ? ` ${applyModifiers(handles.raceBadge, kind)}` : ''
      }`}
      title={title}
    >
      {children}
    </span>
  );
};

export default RaceBadge;
