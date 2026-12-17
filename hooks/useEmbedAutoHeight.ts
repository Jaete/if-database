'use client';

import { useEffect } from 'react';
import { postToHost } from '@/lib/embedHost';

/**
 * Tells the forum how tall the document is so it can size this iframe to fit.
 * Sends `embed:resize` on mount and whenever the content changes (throttled to
 * one message per frame). The layout must not depend on the viewport height, or
 * the iframe growing would grow the measure.
 */
export function useEmbedAutoHeight(forumOrigin?: string) {
  useEffect(() => {
    if (window.parent === window) return;
    const root = document.documentElement;
    let last = -1;
    let frame = 0;

    const send = () => {
      frame = 0;
      const height = Math.ceil(root.getBoundingClientRect().height);
      if (height === last || height <= 0) return;
      last = height;
      postToHost(forumOrigin, { type: 'embed:resize', height });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(send);
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    observer.observe(document.body);
    schedule();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [forumOrigin]);
}
