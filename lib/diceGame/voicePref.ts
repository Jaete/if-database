/** Whether the rivals' recorded lines are heard. On unless turned off. */
export const VOICE_PREF_KEY = 'ifdb-dados-vozes';
const listeners = new Set<() => void>();
let chosen: boolean | null = null;

export const getVoicePref = () => {
  if (chosen !== null) return chosen;
  try {
    chosen = localStorage.getItem(VOICE_PREF_KEY) !== 'off';
  } catch {
    chosen = true;
  }
  return chosen;
};

export const getServerVoicePref = () => true;

export const setVoicePref = (on: boolean) => {
  chosen = on;
  try {
    localStorage.setItem(VOICE_PREF_KEY, on ? 'on' : 'off');
  } catch {
    // The choice still holds for this visit.
  }
  listeners.forEach((listener) => listener());
};

export const subscribeVoicePref = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
