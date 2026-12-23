'use client';

import { useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import HybridBuilderHandles from '../handles';

/** Longer texts start clamped to three lines. */
const LONG = 190;

const TraitText = ({ text }: { text: string }) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <>
      <p
        className={`${handles.crMixText}${
          long && !open ? ` ${applyModifiers(handles.crMixText, 'clamp')}` : ''
        }`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          className={handles.crMixLink}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Recolher' : 'Ler tudo'}
        </button>
      )}
    </>
  );
};

export default TraitText;
