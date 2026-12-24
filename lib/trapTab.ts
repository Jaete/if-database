const FOCUSABLE = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled)',
  'textarea:not(:disabled)',
  'select:not(:disabled)',
  'summary',
  '[tabindex="0"]',
].join(',');

/** Keeps Tab inside `container`: wraps around at both ends. */
export function trapTab(
  event: {
    key: string;
    shiftKey: boolean;
    preventDefault: () => void;
  },
  container: HTMLElement
) {
  if (event.key !== 'Tab') return;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE)
  ).filter((el) => el.getClientRects().length > 0);
  if (!items.length) return event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const leaving = event.shiftKey ? at <= 0 : at === items.length - 1;
  if (!leaving && at !== -1) return;
  event.preventDefault();
  items[event.shiftKey ? items.length - 1 : 0].focus();
}
