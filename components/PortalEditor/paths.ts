// Paths of the portal content. The validator reports `quests[1].title`; the
// editor works with `quests.1.title`.

type Json = Record<string, unknown> | unknown[];

/** `quests[1].title` -> `quests.1.title`. */
export const normalizePath = (path: string) =>
  path.replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '');

/** DOM id of the control that edits `path` (used to focus it from an error). */
export const portalFieldId = (path: string) =>
  `portal-field-${path.replace(/\./g, '-')}`;

export function getIn(source: unknown, path: string): unknown {
  let current: unknown = source;
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/**
 * Immutable set. Only the objects along the path are copied. `undefined`
 * removes the key (the validator rejects a present-but-empty optional field).
 */
export function setIn<T>(source: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const write = (node: unknown, depth: number): unknown => {
    const key = keys[depth];
    const last = depth === keys.length - 1;
    const base = (node ?? (/^\d+$/.test(key) ? [] : {})) as Json;
    if (Array.isArray(base)) {
      const copy = [...base];
      const index = Number(key);
      copy[index] = last ? value : write(base[index], depth + 1);
      return copy;
    }
    const copy: Record<string, unknown> = { ...base };
    if (last && value === undefined) delete copy[key];
    else copy[key] = last ? value : write(base[key], depth + 1);
    return copy;
  };
  return write(source, 0) as T;
}

/** Deep equality that ignores key order (Mongo does not keep it stable). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) =>
      Object.hasOwn(b, key) &&
      sameJson(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      )
  );
}

/** Leaf paths whose value differs between two contents (for the conflict diff). */
export function diffPaths(a: unknown, b: unknown, path = ''): string[] {
  if (sameJson(a, b)) return [];
  const isObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) {
    return [path];
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((key) =>
    diffPaths(a[key], b[key], path ? `${path}.${key}` : key)
  );
}

/**
 * Id of the list item an error path lives in (so the form can open it before
 * focusing the field). Lists carry an `id`; the menu dialogs (`sections`) are a
 * record, whose items are identified by their key. Inside a block
 * (`rows.N.blocks.M.items.K.…`) the item is the one of `items`, not the row.
 */
export function itemIdOfPath(content: unknown, path: string): string | null {
  const parts = path.split('.');
  if (parts[0] === 'sections') return parts.length >= 2 ? parts[1] : null;
  let listEnd: number;
  if (parts[0] === 'rows') {
    const items = parts.indexOf('items');
    listEnd =
      items >= 0 && /^\d+$/.test(parts[items + 1] ?? '') ? items + 1 : -1;
  } else {
    listEnd = parts.findIndex((part) => /^\d+$/.test(part));
  }
  if (listEnd <= 0) return null;
  const list = getIn(content, parts.slice(0, listEnd).join('.'));
  const item = Array.isArray(list) ? list[Number(parts[listEnd])] : null;
  const id = (item as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : null;
}
