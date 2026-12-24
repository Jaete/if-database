'use client';

import { useEffect, useRef } from 'react';

const layers: { current: () => void }[] = [];

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  event.preventDefault();
  event.stopPropagation();
  layers.at(-1)?.current();
}

/**
 * Escape closes only the last layer opened, never what holds it. It runs in the
 * capture phase of the document: an open `Dropdown` (window) still goes first.
 */
export const useEscapeLayer = (active: boolean, onClose: () => void) => {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!active) return;
    if (!layers.length) document.addEventListener('keydown', onKey, true);
    layers.push(close);
    return () => {
      layers.splice(layers.indexOf(close), 1);
      if (!layers.length) {
        document.removeEventListener('keydown', onKey, true);
      }
    };
  }, [active]);
};
