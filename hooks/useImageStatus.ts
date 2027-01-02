'use client';

import { useCallback, useState } from 'react';

export type TImageStatus = 'loading' | 'loaded' | 'error';

/**
 * Tells when an <img> is ready, so a skeleton can stand in until then.
 * `onLoad` may have fired before hydration (cached or server-rendered image),
 * so the ref reads `complete` once when the element mounts. Status belongs to
 * one src: a new src starts over as loading.
 */
export function useImageStatus(src: string) {
  const [state, setState] = useState<{ src: string; status: TImageStatus }>();
  const status = state?.src === src ? state.status : 'loading';

  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img?.complete) return;
      setState({ src, status: img.naturalWidth > 0 ? 'loaded' : 'error' });
    },
    [src]
  );

  return {
    status,
    ref,
    onLoad: () => setState({ src, status: 'loaded' }),
    onError: () => setState({ src, status: 'error' }),
  };
}
