'use client';

import type { CSSProperties } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon, ChevronUpIcon } from '../Icons';
import RichText from '../RichText';
import { useItemClamp } from './useItemClamp';
import ItemClampHandles from './handles';
import '@/styles/components/itemClamp.scss';

interface IProps {
  text: string;
  // Linhas visíveis recolhido.
  lines: number;
  className?: string;
}

/** Parágrafo que recolhe acima de `lines` linhas, com "Ver mais" suave. */
const ItemClamp = ({ text, lines, className }: IProps) => {
  const handles = useCssHandles(ItemClampHandles);
  const { ref, open, overflows, toggle, style } = useItemClamp(text, lines);
  const clamped = overflows && !open;
  return (
    <div className={`${handles.itemClamp}${className ? ` ${className}` : ''}`}>
      <div
        ref={ref}
        className={`${handles.itemClampText}${
          clamped ? ` ${applyModifiers(handles.itemClampText, 'clamped')}` : ''
        }`}
        style={{ '--item-clamp-lines': lines, ...style } as CSSProperties}
      >
        <RichText text={text} />
      </div>
      {overflows && (
        <button
          type="button"
          className={handles.itemClampMore}
          aria-expanded={open}
          onClick={toggle}
        >
          {open ? 'Ver menos' : 'Ver mais'}
          {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </button>
      )}
    </div>
  );
};

export default ItemClamp;
