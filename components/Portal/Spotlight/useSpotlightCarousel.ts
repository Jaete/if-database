'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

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

export const useSpotlightCarousel = (count: number, simple = false) => {
  // `pos` is an unbounded position on the track (the slide shown is
  // pos mod count), so going from the last slide to the first keeps sliding
  // forward. `from` is where the last move started, to render the slides in
  // between.
  const [move, setMove] = useState({ pos: 0, from: 0 });
  // Pointer over the carousel or focus inside it.
  const [engaged, setEngaged] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const reduced = useReducedMotion();

  // Rotation is decided by prefers-reduced-motion and the simple visual mode.
  // It also pauses while the pointer or focus is inside (behaviour, not a
  // button) and in a hidden tab.
  const rotates = !reduced && !simple && count > 1;
  const running = rotates && !engaged && !tabHidden;
  const mod = (value: number) =>
    count > 0 ? ((value % count) + count) % count : 0;
  const current = mod(move.pos);
  const go = (delta: number) =>
    setMove((m) => ({ from: m.pos, pos: m.pos + delta }));

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(
      () => setMove((m) => ({ from: m.pos, pos: m.pos + 1 })),
      INTERVAL_MS
    );
    return () => window.clearTimeout(timer);
  }, [running, move.pos, count]);

  return {
    index: current,
    rotates,
    running,
    pos: move.pos,
    from: move.from,
    mod,
    next: () => go(1),
    prev: () => go(-1),
    goTo: (target: number) => go(target - current),
    setEngaged,
  };
};
