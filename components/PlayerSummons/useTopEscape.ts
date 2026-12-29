'use client';

import { useEffect, useRef } from 'react';

/**
 * Escape for a layer opened over the player drawer. Without this, the drawer
 * below (listening on `window`) would close together with it. `onEscape`
 * returns false when the layer is not open and the key belongs to others.
 */
export const useTopEscape = (onEscape: () => boolean | void) => {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (latest.current() !== false) event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);
};
