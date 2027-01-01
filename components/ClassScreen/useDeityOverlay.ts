'use client';

import { useCallback, useEffect, useState } from 'react';

const MARK = 'deityLayer';

/**
 * Which deity is open over the class: `null` is none, `''` the index. With
 * `history`, opening adds an entry under the same address, so the browser's
 * "back" closes it; the class screen ignores a move that keeps its hash.
 */
export function useDeityOverlay(history: boolean) {
  const [slug, setSlug] = useState<string | null>(null);
  const isOpen = slug !== null;

  const open = (next: string) => {
    if (history && !isOpen) {
      window.history.pushState({ ...window.history.state, [MARK]: true }, '');
    }
    setSlug(next);
  };

  const close = useCallback(() => {
    // Leaving the entry is what closes, through `popstate`.
    if (window.history.state?.[MARK]) window.history.back();
    else setSlug(null);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onPop = () => {
      if (!window.history.state?.[MARK]) setSlug(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isOpen]);

  return { slug, open, change: setSlug, close };
}
