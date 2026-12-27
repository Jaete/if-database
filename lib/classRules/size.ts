/** Natural size category of a race, and the class requirements that ask it. */

import type {
  IKitRequirement,
  TKitSize,
} from '../../db/classDrafts/classKit.d';
import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';
import { fold } from '../raceDoc/text';
import type { ISheetRace } from './types';

const ORDER: TKitSize[] = [
  'tiny',
  'small',
  'medium',
  'large',
  'huge',
  'gargantuan',
];

const WORDS: Record<string, TKitSize> = {
  minusculo: 'tiny',
  miudo: 'tiny',
  pequeno: 'small',
  medio: 'medium',
  grande: 'large',
  enorme: 'huge',
  imenso: 'gargantuan',
  colossal: 'gargantuan',
};

/**
 * One category word, alone or followed by a note ("Grande — 2×2 quadrados").
 * Anything else ("Pequeno ou Médio") is doubt, so `undefined`.
 */
export function sizeCategory(text: string | undefined): TKitSize | undefined {
  const found = /^([a-z]+)\s*(?:$|[—–(,.-])/.exec(fold(text ?? '').trim());
  return found ? WORDS[found[1]] : undefined;
}

export interface IRaceSizeSource {
  size?: string;
  subraces?: readonly { slug?: string; size?: string }[];
}

/**
 * The size the race states for this sheet: the sub-race's, else the race's.
 * Nothing for a mixed sheet, nor while an unchosen sub-race could differ. Never
 * inferred from height or weight.
 */
export function raceSizeOf(
  race: IRaceSizeSource | null | undefined,
  choice?: ICitizenRaceChoice
): string | undefined {
  if (!race || choice?.parents?.length) return undefined;
  const subraces = race.subraces ?? [];
  const own = subraces.find((s) => s.slug === choice?.subrace);
  if (own) return own.size || race.size || undefined;
  const differs = subraces.some(
    (s) => s.size && sizeCategory(s.size) !== sizeCategory(race.size)
  );
  return differs ? undefined : race.size || undefined;
}

/** `undefined` when the sheet's category is not known. */
export function sizeFit(
  requirement: Extract<IKitRequirement, { kind: 'size' }>,
  race: ISheetRace
): boolean | undefined {
  const size = sizeCategory(race.size);
  if (!size) return undefined;
  const at = ORDER.indexOf(size);
  const { min, max } = requirement;
  return (
    (!min || at >= ORDER.indexOf(min)) && (!max || at <= ORDER.indexOf(max))
  );
}
