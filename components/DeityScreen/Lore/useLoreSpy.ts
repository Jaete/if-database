'use client';

import { useEffect, useRef, useState } from 'react';

/** Distance from the top of the window at which a section becomes current. */
const LINE = 180;

/** Which lore section is being read, to light it in the table of contents. */
export function useLoreSpy() {
  const ref = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const onScroll = (event: Event) => {
      const box = event.target;
      const sections = ref.current?.querySelectorAll('[data-lore-section]');
      if (!(box instanceof Element) || !sections?.length) return;
      if (!box.contains(ref.current)) return;
      const ended = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
      const passed = [...sections].filter(
        (s) => s.getBoundingClientRect().top < LINE
      ).length;
      setCurrent(ended ? sections.length - 1 : Math.max(0, passed - 1));
    };
    // Captured: the scrolling box differs between desktop and phone.
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);

  return { ref, current };
}
