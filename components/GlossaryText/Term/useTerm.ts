'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';

/** `peek`: by hover or focus; `pinned`: by click or tap. */
type TOpen = 'peek' | 'pinned' | null;

/** Time to move the pointer from the term into the tooltip. */
const LEAVE_DELAY = 150;
const EDGE = 8;
const GAP = 6;

/** Only one tooltip at a time. */
let closeOther: (() => void) | null = null;

export function useTerm() {
  const termRef = useRef<HTMLElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const [open, setOpen] = useState<TOpen>(null);
  const shown = !!open;

  const stay = () => window.clearTimeout(timer.current);
  const close = () => {
    stay();
    setOpen(null);
  };
  const show = (next: TOpen) => {
    stay();
    setOpen(next);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const term = termRef.current;
    const tip = tipRef.current;
    if (!shown || !term || !tip) return;

    const mine = () => setOpen(null);
    closeOther?.();
    closeOther = mine;
    // The top layer: above dialogs, and nothing clips it.
    tip.showPopover?.();

    const place = () => {
      // The first piece, for a term broken across two lines.
      const at = term.getClientRects()[0];
      if (!at) return mine();
      const { clientWidth, clientHeight } = document.documentElement;
      const width = tip.offsetWidth;
      const height = tip.offsetHeight;
      const left = Math.min(
        at.left + at.width / 2 - width / 2,
        clientWidth - width - EDGE
      );
      const above = at.top - height - GAP;
      const top =
        above >= EDGE
          ? above
          : Math.min(at.bottom + GAP, clientHeight - height - EDGE);
      tip.style.left = `${Math.max(EDGE, left)}px`;
      tip.style.top = `${top}px`;
    };
    place();

    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (!term.contains(target) && !tip.contains(target)) mine();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') mine();
      if (event.key !== 'Escape') return;
      // Only the tooltip closes, not the reader or the modal under it.
      event.preventDefault();
      event.stopPropagation();
      mine();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.addEventListener('wheel', mine, { passive: true });
    // A folio turning to the page of the focused term.
    document.addEventListener('transitionend', place, true);
    return () => {
      if (closeOther === mine) closeOther = null;
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('wheel', mine);
      document.removeEventListener('transitionend', place, true);
    };
  }, [shown]);

  const toggle = () => show(open === 'pinned' ? null : 'pinned');

  const hover = {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') show(open ?? 'peek');
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || open !== 'peek') return;
      stay();
      timer.current = window.setTimeout(close, LEAVE_DELAY);
    },
  };

  const term = {
    ...hover,
    onFocus: (event: FocusEvent) => {
      if (event.target.matches(':focus-visible')) show('peek');
    },
    onBlur: close,
    onClick: (event: MouseEvent) => {
      // Not the click of a row or a label around the text.
      event.preventDefault();
      event.stopPropagation();
      toggle();
    },
    onKeyDown: (event: ReactKeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      toggle();
    },
  };

  const tip = {
    ...hover,
    // Portals bubble through React: the row under the term must not click.
    onClick: (event: MouseEvent) => event.stopPropagation(),
  };

  return { termRef, tipRef, shown, term, tip };
}
