// Pure helpers for the list sections.

import { PORTAL_RESERVED_IDS } from '@/lib/portalLimits';
import { SECTION_KEY } from '@/lib/portalValidate';

/** Item ids follow the validator's `^[a-z0-9-]{1,64}$`. */
export const newItemId = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;

export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

/**
 * Drops the item at `from` in the gap `gap` (0..length, counted before the
 * move, as a drop indicator between items). Same list when nothing changes.
 */
export function moveItemTo<T>(list: T[], from: number, gap: number): T[] {
  if (from < 0 || from >= list.length) return list;
  const to = Math.max(0, Math.min(gap > from ? gap - 1 : gap, list.length - 1));
  if (to === from) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export const removeItem = <T>(list: T[], index: number): T[] =>
  list.filter((_, i) => i !== index);

// ── Menu dialogs (`sections` is a record keyed by the dialog identifier) ──

/** First free `dialogo-N` identifier. */
export function nextDialogKey(taken: readonly string[]): string {
  let n = taken.length + 1;
  while (taken.includes(`dialogo-${n}`)) n += 1;
  return `dialogo-${n}`;
}

/** Moves an entry of a record, keeping every other key in place. */
export function moveEntry<T>(
  record: Record<string, T>,
  key: string,
  delta: -1 | 1
): Record<string, T> {
  const entries = Object.entries(record);
  const index = entries.findIndex(([name]) => name === key);
  return Object.fromEntries(moveItem(entries, index, delta));
}

/** Renames a key without changing its position. */
export function renameKey<T>(
  record: Record<string, T>,
  from: string,
  to: string
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).map(([name, value]) => [
      name === from ? to : name,
      value,
    ])
  );
}

export type DialogKeyProblem = 'invalid' | 'taken' | 'reserved' | null;

/**
 * Why `next` cannot be the identifier of the dialog now called `current`.
 * `blockIds` are the anchors of the home's blocks: a dialog key shares the
 * `#anchor` namespace with them (and with the ids the page already uses).
 */
export function dialogKeyProblem(
  next: string,
  current: string,
  taken: readonly string[],
  blockIds: readonly string[] = []
): DialogKeyProblem {
  if (!SECTION_KEY.test(next)) return 'invalid';
  if (
    blockIds.includes(next) ||
    (PORTAL_RESERVED_IDS as readonly string[]).includes(next) ||
    next.endsWith('-titulo')
  ) {
    return 'reserved';
  }
  if (next !== current && taken.includes(next)) return 'taken';
  return null;
}
