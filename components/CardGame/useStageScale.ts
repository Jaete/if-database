'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { STAGE, type TPoint } from './layout';

/** Fits the fixed-size table inside the room. */
export const useStageScale = () => {
  const roomRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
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

  /** Screen coordinates to table coordinates. */
  const toStage = useCallback((clientX: number, clientY: number): TPoint => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    const k = rect.width / STAGE.width;
    return [(clientX - rect.left) / k, (clientY - rect.top) / k];
  }, []);

  return { roomRef, stageRef, scale, toStage };
};
