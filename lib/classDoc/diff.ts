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
