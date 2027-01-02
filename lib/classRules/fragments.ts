/**
 * Temporal Fragments of the Time Mage. Like Faith, the sheet stores only what
 * is spent (`current`, absent = full reserve) and what the staff overrode
 * (`max`); the maximum of the rule is the class level. Pure.
 */

import type { IClassKit } from '../../db/classes/classKit.d';

/** Id of the kit resource that turns the counter on. */
export const FRAGMENTS_RESOURCE = 'fragmentos-temporais';

/** "Instantes Sobrepostos" gives the second use of the round. */
const SECOND_USE_LEVEL = 17;

/** `fragments` as the sheet stores it. */
export interface ISheetFragments {
  current?: number;
  max?: number;
}

/** What the sheet screens show. */
export interface IKitSheetFragments {
  current: number;
  max: number;
  ruleMax: number;
  usesPerRound: number;
}

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;

export function fragmentsView(
  kit: IClassKit,
  level: number,
  value: unknown
): IKitSheetFragments | undefined {
  if (!kit.resources?.some((r) => r.id === FRAGMENTS_RESOURCE)) {
    return undefined;
  }
  const stored = (value ?? {}) as Record<string, unknown>;
  // One class per sheet: the sheet level is the Time Mage level.
  const ruleMax = level;
  const max = count(stored.max) ?? ruleMax;
  return {
    current: Math.min(count(stored.current) ?? max, max),
    max,
    ruleMax,
    usesPerRound: level >= SECOND_USE_LEVEL ? 2 : 1,
  };
}
