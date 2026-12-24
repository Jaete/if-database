// A screen with unsaved work can hold back in-app navigation and ask first.
type TGuard = (proceed: () => void) => void;

let guard: TGuard | null = null;

/** Returns the function that takes the guard down. */
export const setNavigationGuard = (next: TGuard) => {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
};

/** True when a screen took over: cancel, and let `proceed` redo it later. */
export const holdNavigation = (proceed: () => void): boolean => {
  if (!guard) return false;
  guard(proceed);
  return true;
};
