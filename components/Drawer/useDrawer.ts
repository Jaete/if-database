'use client';

import { useEffect, useRef, useState } from 'react';

export const useDrawer = (eventKey: string = 'drawer') => {
  const [isOpen, setIsOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleClose = () => setIsOpen(false);

    window.addEventListener(`${eventKey}:open`, handleOpen);
    window.addEventListener(`${eventKey}:close`, handleClose);

    return () => {
      window.removeEventListener(`${eventKey}:open`, handleOpen);
      window.removeEventListener(`${eventKey}:close`, handleClose);
    };
  }, [eventKey]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // The closed drawer is inert (see Drawer), so focus has to be handed in when
  // it opens and given back to the opener when it closes.
  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;

    if (isOpen) {
      const active = document.activeElement;
      returnFocusTo.current =
        active instanceof HTMLElement && active !== document.body
          ? active
          : null;
      drawer.focus({ preventScroll: true });
      return;
    }

    const target = returnFocusTo.current;
    returnFocusTo.current = null;
    const active = document.activeElement;
    const lost = !active || active === document.body || drawer.contains(active);
    if (target?.isConnected && lost) target.focus({ preventScroll: true });
  }, [isOpen]);

  const handleClose = () => setIsOpen(false);

  return { isOpen, handleClose, drawerRef };
};
