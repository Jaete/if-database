import type { IClassAvailability } from './types';

/** Who may see an unfinished class, and who may still take one. */

export const DEFAULT_UNAVAILABLE_REASON = 'em reformulação';

/** Query form of `isPublicClass`, for the `classes` collection. */
export const PUBLIC_CLASS_FILTER = {
  $or: [{ edition: { $ne: 2 } }, { 'kit.status': 'published' }],
};

type ClassDoc = object & { edition?: number; kit?: unknown };

/** Edit trail of a 2.0 class: names who edited, never public. */
interface IStoredEdits {
  kitBase?: unknown;
  kitEdits?: unknown;
  kitRev?: unknown;
}

/** An edition 2 class is public only once its kit is published. */
export function isPublicClass(klass: ClassDoc): boolean {
  if (klass.edition !== 2) return true;
  return (klass.kit as { status?: string } | undefined)?.status === 'published';
}

/**
 * The raw class document as a reader may receive it: nothing at all when it is
 * unfinished, and never the raw kit (it carries the editorial trail; public
 * readers get `IClassView`).
 */
export function publicClass<T extends ClassDoc>(
  klass: T,
  isStaff: boolean
): T | null {
  if (isStaff) return klass;
  if (!isPublicClass(klass)) return null;
  const rest = { ...klass };
  delete rest.kit;
  delete (rest as IStoredEdits).kitBase;
  delete (rest as IStoredEdits).kitEdits;
  delete (rest as IStoredEdits).kitRev;
  delete (rest as IClassAvailability).supersededBy;
  return rest;
}

/** The short reason a class takes no new sheets, or null when it does. */
export function closedClassReason(klass: IClassAvailability): string | null {
  return klass.selectable === false
    ? klass.unavailableReason || DEFAULT_UNAVAILABLE_REASON
    : null;
}

/**
 * Why a sheet may not take this class, or null. Staff edits are never bound by
 * it; the caller decides who is staff.
 */
export function closedClassMessage(
  klass: ClassDoc & IClassAvailability & { name?: string }
): string | null {
  if (klass.selectable !== false && isPublicClass(klass)) return null;
  const reason = klass.unavailableReason || DEFAULT_UNAVAILABLE_REASON;
  return `${klass.name ?? 'Esta classe'} está ${reason} e não aceita fichas novas.`;
}

/** An availability cell that restricts nothing, however a document words it. */
export const isOpenToAll = (availability: string) =>
  /^(Convencional|Geral)$/.test(availability);
