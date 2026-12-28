'use client';

import { useState } from 'react';

import { useThemePreference } from '@/hooks/useThemePreference';
import { usePortalSession } from '../forumSession';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** State and action of the "Modo escuro" switch. */
export function useQuickTheme() {
  const { preference, systemIsDark } = useThemePreference();
  const { simple, saveTheme } = usePortalSession();
  const isDark = preference === 'system' ? systemIsDark : preference === 'dark';
  // Only after a click: hydration also flips the switch and must not animate.
  const [toggled, setToggled] = useState(false);

  return {
    isDark,
    animateGlyph: toggled && !simple,
    toggleTheme: () => {
      setToggled(true);
      const apply = () => saveTheme(isDark ? 'light' : 'dark');
      // Cross-fade of the whole page; off in the simple mode and reduced motion.
      const animate =
        !simple &&
        'startViewTransition' in document &&
        !window.matchMedia(REDUCED_QUERY).matches;
      if (animate) document.startViewTransition(apply);
      else apply();
    },
  };
}
