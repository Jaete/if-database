'use client';

import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

// Distance from the trigger and from the screen edges.
const OFFSET = 14;
const EDGE = 8;

/**
 * Keeps a fixed panel centred under its trigger. Fixed, because the bar's list
 * scrolls sideways up to 1100px and would clip an absolute panel.
 */
export function useAnchoredPanel(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  onListScroll: () => void
) {
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!open || !trigger || !panel) return;
    const place = () => {
      const at = trigger.getBoundingClientRect();
      const max = document.documentElement.clientWidth - panel.offsetWidth;
      const left = at.left + at.width / 2 - panel.offsetWidth / 2;
      panel.style.left = `${Math.max(EDGE, Math.min(left, max - EDGE))}px`;
      panel.style.top = `${at.bottom + OFFSET}px`;
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.contains(trigger)) onListScroll();
      else place();
    };
    place();
    window.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    return () =>
      window.removeEventListener('scroll', onScroll, { capture: true });
  }, [open, triggerRef, panelRef, onListScroll]);
}
