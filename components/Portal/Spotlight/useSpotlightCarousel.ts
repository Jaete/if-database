'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import { wrapSlide } from '@/lib/portalView';

// Slides change every 8 s.
const INTERVAL_MS = 8000;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

// Server snapshot is "reduced": nothing rotates before hydration.
const useReducedMotion = () =>
  useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true
  );

export const useSpotlightCarousel = (count: number, autoplay: boolean) => {
  const [index, setIndex] = useState(0);
  // The reader's own pause button.
  const [stopped, setStopped] = useState(false);
  // Pointer over the carousel or focus inside it.
  const [engaged, setEngaged] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const reduced = useReducedMotion();

  // Automatic rotation exists (and needs a pause control, WCAG 2.2.2) only
  // when allowed, wanted and there is something to rotate to.
  const rotates = autoplay && !reduced && count > 1;
  const running = rotates && !stopped && !engaged && !tabHidden;
  // Index is clamped here: the slide list may shrink while editing.
  const current = count > 0 ? Math.min(index, count - 1) : 0;

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(
      () => setIndex(wrapSlide(current, 1, count)),
      INTERVAL_MS
    );
    return () => window.clearTimeout(timer);
  }, [running, current, count]);

  return {
    index: current,
    rotates,
    running,
    // What the reader sees: paused by the button, hover/focus or a hidden tab.
    paused: !running,
    next: () => setIndex(wrapSlide(current, 1, count)),
    prev: () => setIndex(wrapSlide(current, -1, count)),
    goTo: (target: number) => setIndex(wrapSlide(target, 0, count)),
    toggleStopped: () => setStopped((value) => !value),
    setEngaged,
  };
};
