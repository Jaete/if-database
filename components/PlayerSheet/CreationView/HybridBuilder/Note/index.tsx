'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { THybridLevel } from '@/lib/hybrid/rules';
import HybridBuilderHandles from '../handles';

export type TTone = THybridLevel | 'accent' | 'neutral';

export const LEVEL_LABEL: Record<THybridLevel, string> = {
  block: 'Bloqueado',
  warning: 'Aviso',
  review: 'Revisão do narrador',
  incomplete: 'Falta',
};

export const Tag = ({
  tone = 'neutral',
  children,
}: {
  tone?: TTone;
  children: ReactNode;
}) => {
  const handles = useCssHandles(HybridBuilderHandles);
  return (
    <span
      className={`${handles.crMixTag} ${applyModifiers(handles.crMixTag, tone)}`}
    >
      {children}
    </span>
  );
};

interface IProps {
  level: THybridLevel | 'neutral';
  /** Replaces the level's own label. */
  label?: string;
  children: ReactNode;
}

/** A tag and its sentence. */
const Note = ({ level, label, children }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  return (
    <p className={handles.crMixMsg}>
      <Tag tone={level}>
        {label ?? (level === 'neutral' ? '' : LEVEL_LABEL[level])}
      </Tag>
      <span>{children}</span>
    </p>
  );
};

export default Note;
