import type { IClassKit } from '../../db/classDrafts/classKit.d';

/** Paths where two JSON values differ ("powers.3.description"). */
export function diffPaths(a: unknown, b: unknown, path = ''): string[] {
  if (a === b) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return [path || '(raiz)'];
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(
    (key) => diffPaths(left[key], right[key], path ? `${path}.${key}` : key)
  );
}

/** Every id a sheet could point at, with the name to show. */
function idsOf(kit: IClassKit) {
  const out = new Map<string, string>();
  for (const [kind, pieces] of [
    ['power', kit.powers],
    ['archetype', kit.archetypes],
    ['stance', kit.stances],
    ['choice', kit.choiceSets],
    ['resource', kit.resources],
  ] as const) {
    for (const piece of pieces) out.set(`${kind}:${piece.id}`, piece.name);
  }
  for (const set of kit.choiceSets) {
    for (const option of set.options) {
      out.set(`option:${set.id}/${option.id}`, option.name);
    }
  }
  return out;
}

/** Ids of the previous draft that the new kit no longer has (a rename, too). */
export function removedIds(before: IClassKit | undefined, after: IClassKit) {
  if (!before) return [];
  const kept = idsOf(after);
  return [...idsOf(before)]
    .filter(([id]) => !kept.has(id))
    .map(([id, name]) => `${id} ("${name}")`);
}
