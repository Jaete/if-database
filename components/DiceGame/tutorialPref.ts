/** Whether the tutorial was already opened on this browser. */
export const TUTORIAL_SEEN_KEY = 'ifdb-dados-tutorial';
const listeners = new Set<() => void>();
let seen: boolean | null = null;

export const getTutorialSeen = () => {
  if (seen !== null) return seen;
  try {
    seen = localStorage.getItem(TUTORIAL_SEEN_KEY) === 'seen';
  } catch {
    seen = false;
  }
  return seen;
};

/** On the server nothing lights up, so a returning player sees no flash. */
export const getServerTutorialSeen = () => true;

export const setTutorialSeen = () => {
  seen = true;
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, 'seen');
  } catch {
    // Still remembered for this visit.
  }
  listeners.forEach((listener) => listener());
};

export const subscribeTutorialSeen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
