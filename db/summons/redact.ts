import type { ISummonView } from './summon';

/**
 * What a reader may see of a species: a draft only exists for the staff, and so
 * do the linked class power, the state of the origin and the form usage. A
 * reserved archetype is not named; without proof that it is open, it is hidden.
 */
export function redactSummon<T extends object>(
  doc: T,
  isStaff: boolean
): T | null {
  if (isStaff) return doc;
  const copy = { ...(doc as unknown as ISummonView) };
  if (copy.status !== 'published') return null;
  const { origin, originStatus } = copy;
  if (origin && originStatus?.archetypeReserved !== false) {
    const shown = { ...origin };
    delete shown.archetypeSlug;
    delete shown.archetypeName;
    copy.origin = shown;
  }
  delete copy.originStatus;
  delete copy.formUsage;
  copy.powers = (copy.powers ?? []).map((power) => {
    const shown = { ...power };
    delete shown.classPowerId;
    return shown;
  });
  return copy as unknown as T;
}
