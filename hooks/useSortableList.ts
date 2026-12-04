'use client';

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface IDragPoint {
  x: number;
  y: number;
}

interface IOptions<TTarget> {
  /** Grip selector; the grip's `data-drag-handle` is the key of the item. */
  handleSelector?: string;
  /** Where the item would land with the pointer at `point`; null = nowhere. */
  resolve: (point: IDragPoint, key: string) => TTarget | null;
  /** Name shown in the floating preview. */
  labelOf: (key: string) => string;
  /** Short hint shown next to the name in the preview. */
  hintOf?: (target: TTarget) => string;
  onStart?: (key: string) => void;
  /** Called when the target changes (also back to null). */
  onTarget?: (target: TTarget | null, key: string) => void;
  onDrop: (key: string, target: TTarget) => void;
  /** Esc, pointer cancelled, or released over nothing. */
  onCancel?: (
    key: string,
    reason: 'escape' | 'interrupted' | 'nowhere'
  ) => void;
  ghostClass: string;
  ghostNameClass: string;
  ghostHintClass: string;
}

const THRESHOLD = 5;
const EDGE = 48;
const MAX_SPEED = 18;
const CLICK_GUARD_MS = 60;

/** The nearest ancestor that scrolls vertically, or null (the window). */
function scrollParent(from: HTMLElement | null): HTMLElement | null {
  for (let el = from?.parentElement ?? null; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (/(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight) {
      return el;
    }
  }
  return null;
}

/**
 * Drag and drop with pointer events (mouse, touch, pen), no dependency. The
 * caller gives the grips (`data-drag-handle`, with `touch-action: none` in CSS)
 * and `resolve`, which turns a pointer position into a target; this hook runs
 * the gesture: threshold, floating preview, edge auto-scroll, Esc to cancel,
 * and swallowing the click that follows a drop.
 *
 * Spread `onPointerDown` on the container. `dragKey`/`target` drive the visual
 * state (the dragged item, the drop indicator).
 */
export function useSortableList<TTarget>(options: IOptions<TTarget>) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [target, setTarget] = useState<TTarget | null>(null);
  const latest = useRef(options);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    latest.current = options;
  });
  // A drag in progress ends with the component.
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // A gesture whose pointerup was lost (released outside the window, say)
    // must not block the next one.
    stop.current?.();
    const grip = (event.target as HTMLElement).closest<HTMLElement>(
      latest.current.handleSelector ?? '[data-drag-handle]'
    );
    const rawKey = grip?.dataset.dragHandle;
    if (!grip || !rawKey || !event.currentTarget.contains(grip)) return;

    const key: string = rawKey;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let active = false;
    let point: IDragPoint = { x: startX, y: startY };
    let current: TTarget | null = null;
    let currentJson = 'null';
    let ghost: HTMLElement | null = null;
    let hint: HTMLElement | null = null;
    let frame = 0;
    let scroller: HTMLElement | null = null;

    const refresh = () => {
      const next = latest.current.resolve(point, key);
      const json = JSON.stringify(next);
      if (json === currentJson) return;
      currentJson = json;
      current = next;
      setTarget(next);
      if (hint) {
        hint.textContent =
          next && latest.current.hintOf ? latest.current.hintOf(next) : '';
      }
      latest.current.onTarget?.(next, key);
    };

    const placeGhost = () => {
      if (ghost) {
        ghost.style.transform = `translate(${point.x + 14}px, ${point.y + 14}px)`;
      }
    };

    // Scrolls the list while the pointer rests near its top/bottom edge.
    const autoScroll = () => {
      frame = requestAnimationFrame(autoScroll);
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const bottom = scroller
        ? scroller.getBoundingClientRect().bottom
        : window.innerHeight;
      let speed = 0;
      if (point.y < top + EDGE) {
        speed = -MAX_SPEED * Math.min(1, (top + EDGE - point.y) / EDGE);
      } else if (point.y > bottom - EDGE) {
        speed = MAX_SPEED * Math.min(1, (point.y - (bottom - EDGE)) / EDGE);
      }
      if (speed === 0) return;
      if (scroller) scroller.scrollTop += speed;
      else window.scrollBy(0, speed);
      refresh();
    };

    const begin = () => {
      active = true;
      scroller = scrollParent(event.currentTarget);
      const opts = latest.current;
      ghost = document.createElement('div');
      ghost.className = opts.ghostClass;
      ghost.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = opts.ghostNameClass;
      name.textContent = opts.labelOf(key);
      hint = document.createElement('span');
      hint.className = opts.ghostHintClass;
      ghost.append(name, hint);
      document.body.append(ghost);
      placeGhost();
      document.body.style.userSelect = 'none';
      window.getSelection()?.removeAllRanges();
      setDragKey(key);
      opts.onStart?.(key);
      frame = requestAnimationFrame(autoScroll);
      refresh();
    };

    const finish = (pointerReleased = false) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onInterrupt);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onBlur);
      cancelAnimationFrame(frame);
      ghost?.remove();
      document.body.style.userSelect = '';
      stop.current = null;
      setDragKey(null);
      setTarget(null);
      if (active) {
        // The click that ends a drag must not open or toggle anything.
        const swallow = (e: Event) => {
          e.stopPropagation();
          e.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        const release = () => {
          window.removeEventListener('click', swallow, true);
          window.removeEventListener('pointerup', onLateUp, true);
          window.removeEventListener('pointercancel', onLateCancel, true);
        };
        // After a pointerup the click follows right away; a pointercancel
        // produces no click.
        function onLateUp() {
          setTimeout(release, CLICK_GUARD_MS);
        }
        function onLateCancel() {
          release();
        }
        if (pointerReleased) {
          setTimeout(release, CLICK_GUARD_MS);
        } else {
          // Esc while the button is still down: keep swallowing until the
          // release, whose click would otherwise hit the node under the pointer.
          window.addEventListener('pointerup', onLateUp, true);
          window.addEventListener('pointercancel', onLateCancel, true);
        }
      }
    };

    const abort = (
      reason: 'escape' | 'interrupted' | 'nowhere',
      pointerReleased = false
    ) => {
      const was = active;
      finish(pointerReleased || reason === 'interrupted');
      if (was) latest.current.onCancel?.(key, reason);
    };

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      point = { x: e.clientX, y: e.clientY };
      if (!active) {
        if (Math.hypot(point.x - startX, point.y - startY) < THRESHOLD) return;
        begin();
      }
      e.preventDefault();
      placeGhost();
      refresh();
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      if (!active) return finish(true);
      point = { x: e.clientX, y: e.clientY };
      refresh();
      const dropped = current;
      if (dropped === null) return abort('nowhere', true);
      finish(true);
      latest.current.onDrop(key, dropped);
    }

    function onInterrupt(e: PointerEvent) {
      if (e.pointerId === pointerId) abort('interrupted');
    }

    function onBlur() {
      abort('interrupted');
    }

    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      abort('escape');
    }

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onInterrupt);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onBlur);
    stop.current = () => finish(true);
  };

  return { dragKey, target, dragging: dragKey !== null, onPointerDown };
}
