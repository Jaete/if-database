'use client';

import { useEffect, useRef } from 'react';

/** Tags the extra history entry, so a later visit recognises it. */
const MARK = 'diceBackGuard';

/**
 * Catches the device's back button while `armed`: an extra history entry of the
 * same page is stacked, so going back only asks. Returns how to really leave.
 */
export const useBackGuard = (armed: boolean, onBack: () => void) => {
  const latest = useRef({ armed, onBack });
  /** The extra entry is on top of the history. */
  const stacked = useRef(false);
  /** Set while we go back ourselves, with what to do once there. */
  const after = useRef<(() => void) | null>(null);

  useEffect(() => {
    latest.current = { armed, onBack };
  });

  const stack = () => {
    // Keeps the state the router relies on.
    window.history.pushState({ ...window.history.state, [MARK]: true }, '');
    stacked.current = true;
  };

  const unstack = (then: () => void) => {
    stacked.current = false;
    after.current = then;
    window.history.back();
  };

  useEffect(() => {
    const onPop = () => {
      const then = after.current;
      if (then) {
        after.current = null;
        then();
        return;
      }
      stacked.current = false;
      if (!latest.current.armed) return;
      stack();
      latest.current.onBack();
    };
    window.addEventListener('popstate', onPop);
    // Mounted on an extra entry left behind (a reload, or back from a page
    // reached by the menu): it is ours, and is dropped unless still needed.
    if (window.history.state?.[MARK] && !after.current) stacked.current = true;
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (armed && !stacked.current) stack();
    else if (!armed && stacked.current) unstack(() => {});
  }, [armed]);

  return (go: () => void) => {
    latest.current.armed = false;
    if (stacked.current) unstack(go);
    else go();
  };
};
