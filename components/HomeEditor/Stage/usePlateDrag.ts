'use client';

import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

import type { HomePlateKey, IHomePlate, IPoint } from '@/db/home/home';
import { useCssHandles } from '@/hooks/useCssHandles';
import { HOME_PLATE_LIMITS } from '@/lib/homeContent';
import HomeSceneHandles from '../../HomeScene/handles';

const STEP = 0.5;
const BIG_STEP = 5;
// Pointer travel below this is a click, not a drag.
const SLACK = 3;

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;

const place = (x: number, y: number): IPoint => ({
  x: clamp(x, HOME_PLATE_LIMITS.x),
  y: clamp(y, HOME_PLATE_LIMITS.y),
});

interface IDrag {
  key: HomePlateKey;
  pointerId: number;
  startX: number;
  startY: number;
  origin: IHomePlate;
  // Y where the tip is drawn: near the edge CSS holds it short of the saved y.
  drawnY: number;
  width: number;
  height: number;
  movedX: boolean;
  movedY: boolean;
}

const plateOf = (target: EventTarget) =>
  (target as Element).closest<HTMLElement>('[data-plate]');

/**
 * Moving the plates of a HomeScene with pointer or arrows. The handlers go on
 * an ancestor of the scene; positions are percentages of the frame, so a
 * scaled preview needs no correction.
 */
export const usePlateDrag = (
  plates: Record<HomePlateKey, IHomePlate>,
  onMove: (key: HomePlateKey, point: IPoint) => void
) => {
  const scene = useCssHandles(HomeSceneHandles);
  const drag = useRef<IDrag | null>(null);

  const end = () => {
    drag.current = null;
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      const plate = plateOf(event.target);
      const frame = plate?.closest(`.${scene.homeSceneFrame}`);
      if (!plate || !frame) return;
      event.preventDefault();
      plate.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);

      const key = plate.dataset.plate as HomePlateKey;
      const box = frame.getBoundingClientRect();
      const rect = plate.getBoundingClientRect();
      const up = plates[key].tip === 'up';
      const tipY =
        (((up ? rect.top : rect.bottom) - box.top) / box.height) * 100;
      drag.current = {
        key,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        origin: plates[key],
        drawnY: (up ? Math.min : Math.max)(plates[key].y, tipY),
        width: box.width,
        height: box.height,
        movedX: false,
        movedY: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = drag.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      // Per axis, so the hand's jitter across a straight drag changes nothing.
      current.movedX ||= Math.abs(dx) >= SLACK;
      current.movedY ||= Math.abs(dy) >= SLACK;
      if (!current.movedX && !current.movedY) return;
      const x = current.movedX ? (dx / current.width) * 100 : 0;
      const y = current.movedY ? (dy / current.height) * 100 : 0;
      // Moving away from the edge that holds the plate.
      const release = current.origin.tip === 'up' ? y < 0 : y > 0;
      onMove(
        current.key,
        place(
          current.origin.x + x,
          // Starts from what is on screen, or a held plate would not follow the
          // pointer until the saved y caught up.
          (release ? current.drawnY : current.origin.y) + y
        )
      );
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const plate = plateOf(event.target);
      if (!plate) return;
      const step = event.shiftKey ? BIG_STEP : STEP;
      const delta = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key];
      if (!delta) return;
      event.preventDefault();
      const key = plate.dataset.plate as HomePlateKey;
      onMove(key, place(plates[key].x + delta[0], plates[key].y + delta[1]));
    },
  };
};
