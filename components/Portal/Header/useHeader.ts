'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';

import type { IPortalNavItem, PortalViewer } from '@/db/portal/portal';

const SCROLL_DELTA = 6;

const subscribeHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const getHash = () => window.location.hash || '#inicio';
// The server can't know the hash: starts on #inicio and the client corrects it.
const getServerHash = () => '#inicio';

export function useHeader(
  onOpenSection: (key: string) => void,
  onOpenViewer: (key: PortalViewer) => void
) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const current = useSyncExternalStore(subscribeHash, getHash, getServerHash);

  // Esc closes the open menu and hands focus back to the Menu button.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menuRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Hides on scroll down, shows on scroll up. Stays visible while the menu is
  // open, while focus is inside the header and near the top of the page.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    let last = window.scrollY;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(window.scrollY, 0);
      const delta = y - last;
      const keepOpen = open || header.contains(document.activeElement);
      if (y <= header.offsetHeight || keepOpen || delta < -SCROLL_DELTA) {
        setHidden(false);
      } else if (delta > SCROLL_DELTA) {
        setHidden(true);
      }
      if (Math.abs(delta) > SCROLL_DELTA) last = y;
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [open]);

  const toggleMenu = () => setOpen((value) => !value);
  const show = () => setHidden(false);

  // Returns whether the item opened a dialog or a viewer.
  const onNavClick = (
    event: MouseEvent<HTMLElement>,
    item: Pick<IPortalNavItem, 'section' | 'viewer'>
  ) => {
    if (open) menuRef.current?.focus();
    setOpen(false);
    if (item.viewer) {
      // Ctrl/Cmd/Shift/Alt-click on a link keeps the browser's default.
      const modified =
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
      if (modified && event.currentTarget instanceof HTMLAnchorElement) {
        return false;
      }
      event.preventDefault();
      onOpenViewer(item.viewer);
      return true;
    }
    if (item.section) {
      event.preventDefault();
      onOpenSection(item.section);
      return true;
    }
    return false;
  };

  return {
    open,
    hidden,
    current,
    headerRef,
    menuRef,
    toggleMenu,
    show,
    onNavClick,
  };
}
