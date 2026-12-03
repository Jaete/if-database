'use client';

import { useSyncExternalStore } from 'react';

/**
 * Segue uma media query. No servidor e na hidratação devolve `fallback`, então
 * a marcação inicial é a mesma nos dois lados e o valor real entra logo depois.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => fallback
  );
}
