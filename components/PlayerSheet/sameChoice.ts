import type { ICitizenRaceChoice } from '@/db/citizens/citizen.d';

/** Keys sorted and empty lists and objects dropped: absent and empty match. */
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map(canonical) : undefined;
  }
  if (!value || typeof value !== 'object') return value ?? undefined;
  const entries = Object.entries(value)
    .map(([key, item]) => [key, canonical(item)] as const)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

export const sameChoice = (
  a: ICitizenRaceChoice | null | undefined,
  b: ICitizenRaceChoice | null | undefined
) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
