'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { HistoryIcon } from '../../Icons';
import type { ILayered, TFieldSource } from '../layers';
import OriginSlotHandles from './handles';

interface IProps {
  label: string;
  current: ILayered;
  /** What going back would give; absent when there is nothing below. */
  below: ILayered;
  /** The layer being edited. */
  mine: 'own' | 'use';
  /** "invocação" or "animal", when editing only one use. */
  useName?: string;
  onBack: () => void;
  /** What each use says differently. */
  others?: [string, string][];
  onBlur?: () => void;
  children: ReactNode;
}

const BACK_TO: Record<TFieldSource, string> = {
  monster: 'do Bestiário',
  parent: 'da origem',
  own: 'da ficha comum',
  use: 'do uso',
};

/** A field and where its value comes from. */
const OriginSlot = ({
  label,
  current,
  below,
  mine,
  useName,
  onBack,
  others,
  onBlur,
  children,
}: IProps) => {
  const handles = useCssHandles(OriginSlotHandles);
  const own = current.src === mine;
  const tag =
    current.src &&
    {
      use: `Só como ${useName}`,
      own: useName ? 'Ficha comum' : 'Próprio',
      monster: 'Bestiário',
      parent: `De ${current.from}`,
    }[current.src];
  const shown =
    typeof below.value === 'string' || typeof below.value === 'number'
      ? String(below.value)
      : '';
  const from =
    below.src === 'parent' ? `de ${below.from}` : BACK_TO[below.src ?? 'own'];

  return (
    <div
      className={`${handles.smfSource}${!own && current.src ? ` ${applyModifiers(handles.smfSource, 'from')}` : ''}`}
      onBlur={onBlur}
    >
      {children}
      <div className={handles.smfSourceRow}>
        {tag && (
          <span
            className={`${handles.smfSourceTag} ${applyModifiers(handles.smfSourceTag, current.src!)}`}
          >
            {tag}
          </span>
        )}
        {own && below.src && (
          <button
            type="button"
            className={handles.smfSourceBack}
            title={`Voltar ao valor ${from}${shown ? `: ${shown}` : ''}`}
            aria-label={`${label}: voltar ao valor ${from}${shown ? `, ${shown}` : ''}`}
            onClick={onBack}
          >
            <HistoryIcon />
            {shown && shown.length <= 12 ? shown : 'Voltar'}
          </button>
        )}
        {others?.map(([name, value]) => (
          <span key={name} className={handles.smfSourceElse}>
            Como {name}: <b>{value}</b>
          </span>
        ))}
      </div>
    </div>
  );
};

export default OriginSlot;
