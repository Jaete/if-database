// Dragging a card between binder and box, and the magnifier over one.
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FocusEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import type { TPoint } from '../layout';

export type TCardSource = 'binder' | 'box';

/** Horizontal limits of the card box on the 1600 wide scene. */
const BOX_LEFT = 1000;
const BOX_RIGHT = 1332;
const DRAG_THRESHOLD = 7;
const ZOOM_DELAY = 280;

export interface IZoom {
  cardId: string;
  left: number;
  top: number;
}

interface IOptions {
  toStage: (clientX: number, clientY: number) => TPoint;
  canDrag: (cardId: string) => boolean;
  onDrop: (cardId: string, from: TCardSource) => void;
}

const handleOf = (target: EventTarget) =>
  (target as HTMLElement).closest<HTMLElement>('[data-deck-handle]');

export const useCardPointer = ({ toStage, canDrag, onDrop }: IOptions) => {
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [zoom, setZoom] = useState<IZoom | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const swallowClick = useRef(false);
  const release = useRef<() => void>(() => {});
  const point = useRef<TPoint>([0, 0]);

  const place = useCallback(() => {
    const [x, y] = point.current;
    if (ghostRef.current) {
      ghostRef.current.style.transform = `translate(${x - 63}px, ${y - 88}px) rotate(3deg)`;
    }
  }, []);

  useEffect(() => {
    if (dragged) place();
  }, [dragged, place]);

  const hideZoom = useCallback(() => {
    window.clearTimeout(timer.current);
    setZoom(null);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      release.current();
    },
    []
  );

  const showZoom = (handle: HTMLElement) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const cardId = handle.dataset.cardId;
      if (!handle.isConnected || !cardId) return;
      const rect = handle.getBoundingClientRect();
      const [x, y] = toStage(rect.left, rect.top);
      const [right] = toStage(rect.right, rect.top);
      let left = 730;
      if (handle.dataset.deckHandle === 'binder') {
        left = x < 500 ? right + 12 : x - 276;
      }
      setZoom({ cardId, left, top: Math.max(12, Math.min(420, y - 60)) });
    }, ZOOM_DELAY);
  };

  const overBox = (x: number) => x > BOX_LEFT && x < BOX_RIGHT;

  const onPointerDown = (event: ReactPointerEvent) => {
    swallowClick.current = false;
    hideZoom();
    const handle = handleOf(event.target);
    const cardId = handle?.dataset.cardId;
    if (event.button || !handle || !cardId || !canDrag(cardId)) return;
    const from = handle.dataset.deckHandle as TCardSource;
    const start = [event.clientX, event.clientY];
    let moving = false;

    const move = (e: PointerEvent) => {
      if (!moving) {
        const distance = Math.hypot(e.clientX - start[0], e.clientY - start[1]);
        if (distance < DRAG_THRESHOLD) return;
        moving = true;
        hideZoom();
        setDragged(cardId);
      }
      point.current = toStage(e.clientX, e.clientY);
      place();
      setOver(from === 'binder' && overBox(point.current[0]));
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', cancel, true);
      setDragged(null);
      setOver(false);
    };
    const up = (e: PointerEvent) => {
      stop();
      if (!moving) return;
      // The click that follows a drag must not count as one.
      swallowClick.current = true;
      window.setTimeout(() => (swallowClick.current = false), 0);
      const [x] = toStage(e.clientX, e.clientY);
      if (from === 'binder' ? overBox(x) : x < BOX_LEFT) onDrop(cardId, from);
    };
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      stop();
    };
    release.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', cancel, true);
  };

  const onClickCapture = (event: ReactMouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.stopPropagation();
  };

  const onPointerOver = (event: ReactPointerEvent) => {
    const handle = handleOf(event.target);
    if (handle && !dragged) showZoom(handle);
    else hideZoom();
  };

  const onFocus = (event: FocusEvent) => {
    const handle = handleOf(event.target);
    if (handle?.matches(':focus-visible')) showZoom(handle);
    else hideZoom();
  };

  return {
    dragged,
    over,
    zoom,
    hideZoom,
    ghostRef,
    handlers: {
      onPointerDown,
      onClickCapture,
      onPointerOver,
      onPointerLeave: hideZoom,
      onFocus,
    },
  };
};
