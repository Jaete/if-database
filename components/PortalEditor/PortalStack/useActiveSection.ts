'use client';

import { useEffect, type RefObject } from 'react';
import type { PortalScreenId } from '../sections';

// The band under the fixed bar where a section counts as "the current one":
// from just below the bar to a bit above the middle of the window.
const BAND_TOP = 96;
const BAND_BOTTOM_PERCENT = 60;

/**
 * Tells which section of the stack is nearest the top while the page scrolls
 * (the first one, in page order, inside the band). At the very bottom of the
 * page the last section wins, since short sections never reach the band.
 * `signature` changes when the sections do (blocks added, moved or removed).
 */
export function useActiveSection(
  containerRef: RefObject<HTMLElement | null>,
  signature: string,
  onActive: (sectionId: PortalScreenId) => void
) {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const sections = Array.from(
      container.querySelectorAll<HTMLElement>('[data-section]')
    );
    if (sections.length === 0) return;

    const visible = new Set<Element>();
    const pick = () => {
      const first = sections.find((section) => visible.has(section));
      if (first?.dataset.section) {
        onActive(first.dataset.section as PortalScreenId);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        pick();
      },
      { rootMargin: `-${BAND_TOP}px 0px -${BAND_BOTTOM_PERCENT}% 0px` }
    );
    sections.forEach((section) => observer.observe(section));

    const onScroll = () => {
      const atBottom =
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 2;
      const last = sections[sections.length - 1]?.dataset.section;
      if (atBottom && last) onActive(last as PortalScreenId);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [containerRef, signature, onActive]);
}
