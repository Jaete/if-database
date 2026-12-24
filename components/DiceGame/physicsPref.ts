/** Whether this player wants simulated dice. Off unless chosen. */
const KEY = 'ifdb-dados-fisica';
const listeners = new Set<() => void>();
let chosen: boolean | null = null;

export const getPhysicsPref = () => {
  if (chosen !== null) return chosen;
  try {
    chosen = localStorage.getItem(KEY) === 'on';
  } catch {
    chosen = false;
  }
  return chosen;
};

export const getServerPhysicsPref = () => false;

export const setPhysicsPref = (on: boolean) => {
  chosen = on;
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // The choice still holds for this visit.
  }
  listeners.forEach((listener) => listener());
};

export const subscribePhysicsPref = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
