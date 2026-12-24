'use client';

import { useEffect, useState } from 'react';

/** Natural width of the image at `src`, or null while unknown. */
export const useImageWidth = (src: string) => {
  const [loaded, setLoaded] = useState({ src: '', width: 0 });

  useEffect(() => {
    const image = new window.Image();
    image.onload = () => setLoaded({ src, width: image.naturalWidth });
    image.src = src;
    return () => {
      image.onload = null;
    };
  }, [src]);

  return loaded.src === src ? loaded.width : null;
};
