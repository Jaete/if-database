'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

import PortalAdminButtonHandles from '../../AdminButton/handles';

const POS_KEY = 'ifdb-acoes-pos';
const DRAG_MIN = 8;
const EDGE = 8;
const GAP = 8;
const DEFAULT_BOTTOM = 18;

interface IPosition {
  side: 'l' | 'r';
  bottom: number;
}

interface IDrag {
  id: number;
  x: number;
  y: number;
  rect: DOMRect;
  dx: number;
  dy: number;
  moved: boolean;
}

function readPosition(): IPosition {
  try {
    const saved = JSON.parse(window.localStorage.getItem(POS_KEY) ?? 'null');
    if (saved && typeof saved.bottom === 'number') {
      return { side: saved.side === 'l' ? 'l' : 'r', bottom: saved.bottom };
    }
  } catch {
    // Storage blocked or garbled: default spot.
  }
  return { side: 'r', bottom: DEFAULT_BOTTOM };
}

function savePosition(position: IPosition) {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify(position));
  } catch {
    // Storage blocked: the spot lasts until the page is left.
  }
}

/**
 * Applies the spot, moved above the admin button if it would cover it and
 * pulled back inside the viewport. Returns the bottom really used.
 */
function applyPosition(box: HTMLElement, position: IPosition): number {
  let bottom = Math.max(EDGE, position.bottom);
  const move = (next: number) => {
    bottom = next;
    box.style.setProperty('--portal-fab-bottom', `${next}px`);
    return box.getBoundingClientRect();
  };
  box.dataset.side = position.side;
  let rect = move(bottom);
  if (!rect.height) return bottom;
  const other = document
    .querySelector(`.${PortalAdminButtonHandles[0]}`)
    ?.getBoundingClientRect();
  if (
    other &&
    other.left < rect.right &&
    rect.left < other.right &&
    other.top - GAP < rect.bottom &&
    rect.top < other.bottom + GAP
  ) {
    rect = move(bottom + rect.bottom - (other.top - GAP));
  }
  if (rect.top < EDGE) move(Math.max(0, bottom - (EDGE - rect.top)));
  return bottom;
}

// The admin button can mount or unmount after this one: its presence is what
// the spot has to clear.
const hasAdminButton = () =>
  document.querySelector(`.${PortalAdminButtonHandles[0]}`) !== null;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/**
 * Drag to either side of the screen, spot kept in localStorage. Taps are read
 * from the pointer events: after a touch drag, the next tap may come without a
 * click event. Clicks only serve the keyboard.
 */
export function useFloatingDrag(
  onStart: () => void,
  onTap: (byKeyboard: boolean) => void
) {
  const boxRef = useRef<HTMLDivElement>(null);
  const position = useRef<IPosition>({ side: 'r', bottom: DEFAULT_BOTTOM });
  const used = useRef(DEFAULT_BOTTOM);
  const drag = useRef<IDrag | null>(null);

  const reapply = useCallback(() => {
    if (!boxRef.current || drag.current?.moved) return;
    used.current = applyPosition(boxRef.current, position.current);
  }, []);

  useEffect(() => {
    position.current = readPosition();
    reapply();
    window.addEventListener('resize', reapply);
    window.addEventListener('load', reapply);
    let obstacle = hasAdminButton();
    const observer = new MutationObserver(() => {
      const now = hasAdminButton();
      if (now === obstacle) return;
      obstacle = now;
      reapply();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('resize', reapply);
      window.removeEventListener('load', reapply);
      observer.disconnect();
    };
  }, [reapply]);

  const drop = (event: PointerEvent<HTMLButtonElement>) => {
    const done = drag.current;
    const box = boxRef.current;
    if (!done || !box || event.pointerId !== done.id) return;
    drag.current = null;
    if (!done.moved) {
      if (event.type === 'pointerup') onTap(false);
      return;
    }
    const center = done.rect.left + done.rect.width / 2 + done.dx;
    const spot = Math.max(EDGE, Math.round(used.current - done.dy));
    // Lifted by an obstacle and not dragged higher: only the side changes.
    const saved = position.current.bottom;
    const lifted = used.current > saved && used.current + DRAG_MIN >= spot;
    position.current = {
      side: center > document.documentElement.clientWidth / 2 ? 'r' : 'l',
      bottom: lifted ? saved : spot,
    };
    box.style.transform = '';
    delete box.dataset.dragging;
    used.current = applyPosition(box, position.current);
    savePosition(position.current);
  };

  return {
    boxRef,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 || !boxRef.current) return;
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          rect: boxRef.current.getBoundingClientRect(),
          dx: 0,
          dy: 0,
          moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        const current = drag.current;
        const box = boxRef.current;
        if (!current || !box || event.pointerId !== current.id) return;
        const dx = event.clientX - current.x;
        const dy = event.clientY - current.y;
        if (!current.moved) {
          if (Math.hypot(dx, dy) <= DRAG_MIN) return;
          current.moved = true;
          box.dataset.dragging = '';
          onStart();
        }
        const width = document.documentElement.clientWidth;
        const { rect } = current;
        current.dx = clamp(dx, EDGE - rect.left, width - EDGE - rect.right);
        current.dy = clamp(
          dy,
          EDGE - rect.top,
          window.innerHeight - EDGE - rect.bottom
        );
        box.style.transform = `translate(${current.dx}px, ${current.dy}px)`;
      },
      onPointerUp: drop,
      onPointerCancel: drop,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        if (event.detail === 0) onTap(true);
      },
    },
  };
}
