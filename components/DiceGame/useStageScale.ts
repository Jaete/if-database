'use client';

import { useEffect, useRef, useState } from 'react';
import { STAGE } from './layout';

/** Fits the fixed-size table inside the room. */
export const useStageScale = () => {
  const roomRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const room = roomRef.current;
    if (!room) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.min(width / STAGE.width, height / STAGE.height));
    });
    observer.observe(room);
    return () => observer.disconnect();
  }, []);

  return { roomRef, scale };
};
