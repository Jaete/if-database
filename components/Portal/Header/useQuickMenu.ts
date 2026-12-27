'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { useEscapeLayer } from '@/hooks/useEscapeLayer';

/** Open state and keyboard behaviour of one "Ações rápidas" popover. */
export function useQuickMenu() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);

  const close = () => setOpen(false);
  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  useEscapeLayer(open, closeToTrigger);

  useEffect(() => {
    if (!open) return;
    if (byKeyboard.current) {
      panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    }
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('click', onClick);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return {
    open,
    triggerRef,
    panelRef,
    close,
    toggle: (fromKeyboard: boolean) => {
      byKeyboard.current = fromKeyboard;
      setOpen((current) => !current);
    },
    // Tab past either end goes back to the trigger, wherever the panel sits.
    onPanelKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Tab') return;
      const items = event.currentTarget.querySelectorAll('a, button');
      const end = items[event.shiftKey ? 0 : items.length - 1];
      if (event.target !== end) return;
      if (event.shiftKey) event.preventDefault();
      closeToTrigger();
    },
  };
}
