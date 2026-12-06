'use client';

import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';

import type { PortalViewer } from '@/db/portal/portal';
import type { IHeaderItem } from './navItems';

const SCROLL_DELTA = 6;
// Below this, the bar always shows (the forum uses the same 80px).
const TOP_ZONE = 80;

export function useHeader({
  simple,
  bridged,
  onOpenViewer,
  onLogout,
}: {
  simple: boolean;
  bridged: boolean;
  onOpenViewer: (key: PortalViewer) => void;
  onLogout: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Hides on scroll down, shows on scroll up, like the forum's top bar. Stays
  // visible while focus is inside it, and is off in the simple visual mode.
  useEffect(() => {
    const header = headerRef.current;
    if (!header || simple) return;
    let last = window.scrollY;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(window.scrollY, 0);
      const delta = y - last;
      if (
        y <= TOP_ZONE ||
        header.contains(document.activeElement) ||
        delta < -SCROLL_DELTA
      ) {
        setHidden(false);
      } else if (delta > SCROLL_DELTA) {
        setHidden(true);
      }
      if (Math.abs(delta) > SCROLL_DELTA || y <= TOP_ZONE) last = y;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [simple]);

  const onItemClick = (
    event: MouseEvent<HTMLAnchorElement>,
    item: IHeaderItem
  ) => {
    // Ctrl/Cmd/Shift/Alt-click keeps the browser's default.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    if (item.viewer) {
      event.preventDefault();
      onOpenViewer(item.viewer);
    } else if (item.logout && bridged) {
      event.preventDefault();
      onLogout();
    }
  };

  return {
    headerRef,
    hidden: hidden && !simple,
    show: () => setHidden(false),
    onItemClick,
  };
}
