'use client';

import { useEffect, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { STAGE, type TPoint } from '../layout';
import ThreadHandles from './handles';

export interface ICord {
  key: string;
  from: TPoint;
  to: TPoint;
  sag: number;
}

interface IProps {
  cords: ICord[];
  /** Start of the loose end that follows the pointer. */
  aimFrom: TPoint | null;
  aimAt: TPoint;
  toStage: (clientX: number, clientY: number) => TPoint;
}

/** The red thread: aiming and blocking. */
const Thread = ({ cords, aimFrom, aimAt, toStage }: IProps) => {
  const handles = useCssHandles(ThreadHandles);
  const [pointer, setPointer] = useState<TPoint | null>(null);
  const aiming = !!aimFrom;

  useEffect(() => {
    if (!aiming) return;
    const move = (event: PointerEvent) =>
      setPointer(toStage(event.clientX, event.clientY));
    window.addEventListener('pointermove', move);
    return () => {
      window.removeEventListener('pointermove', move);
      setPointer(null);
    };
  }, [aiming, toStage]);

  const all: ICord[] = aimFrom
    ? [...cords, { key: 'aim', from: aimFrom, to: pointer ?? aimAt, sag: 46 }]
    : cords;

  return (
    <svg
      className={handles.cardGameThread}
      width={STAGE.width}
      height={STAGE.height}
      aria-hidden="true"
    >
      {all.map(({ key, from, to, sag }) => {
        const d = `M${from}Q${(from[0] + to[0]) / 2},${
          (from[1] + to[1]) / 2 + sag
        } ${to}`;
        return (
          <g key={key}>
            <path
              d={d}
              className={handles.cardGameThreadShadow}
              transform="translate(3,7)"
            />
            <path d={d} className={handles.cardGameThreadCord} />
            <path d={d} className={handles.cardGameThreadTwist} />
            <circle
              cx={to[0]}
              cy={to[1]}
              r="9"
              className={handles.cardGameThreadKnot}
            />
          </g>
        );
      })}
    </svg>
  );
};

export default Thread;
