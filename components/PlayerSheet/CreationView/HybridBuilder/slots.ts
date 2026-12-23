/**
 * The two sides of the builder over the origins of a choice. Pure; the keys
 * are `lib/hybrid/origins`', and both origins may be the same race.
 */

import type { ICitizenRaceChoice } from '../../../../db/citizens/citizen.d';
import {
  originEntries,
  withOrigins,
  type IOriginEntry,
  type TOriginDraft,
} from '../../../../lib/hybrid/origins';
import { identicalOrigins } from '../../../../lib/hybrid/rules';

export type TSide = 0 | 1;
export type TSlots = [IOriginEntry | null, IOriginEntry | null];

export const SAME_ORIGIN_REASON = 'Já é a outra origem';

/** `loneSide` is where a single origin was chosen; two follow their order. */
export function originSlots(
  choice: ICitizenRaceChoice,
  loneSide: TSide
): TSlots {
  const [first = null, second = null] = originEntries(choice);
  return !second && loneSide === 1 ? [null, first] : [first, second];
}

export const withOriginDetail = (
  choice: ICitizenRaceChoice,
  key: string,
  detail: { subrace?: string; lineage?: string }
) =>
  withOrigins(
    choice,
    originEntries(choice).map((entry) =>
      entry.key === key ? { ...entry, ...detail } : entry
    )
  );

export const withStrongBlood = (choice: ICitizenRaceChoice, key: string) =>
  withOrigins(
    choice,
    originEntries(choice).map((entry) => ({
      ...entry,
      dominant: entry.key === key,
    }))
  );

type TRaces = ReadonlyMap<string, { subraces: readonly { slug: string }[] }>;

/**
 * Why a race (no `subrace`) or a sub-race cannot go beside the other origin;
 * else empty. A race is picked twice only if it has two sub-races to differ.
 */
export function originBlock(
  pick: { race: string; subrace?: string },
  other: IOriginEntry | null,
  races: TRaces
): string {
  if (!other || other.race !== pick.race) return '';
  const blocked = pick.subrace
    ? identicalOrigins([{ ...pick, key: '', dominant: false }, other], races)
    : (races.get(pick.race)?.subraces.length ?? 0) < 2;
  return blocked ? SAME_ORIGIN_REASON : '';
}

/**
 * The choice with another race on one side; the other side is kept. A race
 * whose default sub-race is the other origin's would be identical, which the
 * server refuses: it starts on the first sub-race that differs.
 */
export function withSlotRace(
  choice: ICitizenRaceChoice,
  slots: TSlots,
  side: TSide,
  race: string,
  races: TRaces
): ICitizenRaceChoice {
  const other = slots[side === 0 ? 1 : 0];
  const entry: TOriginDraft = { race };
  if (
    other &&
    identicalOrigins([{ ...entry, key: '', dominant: false }, other], races)
  ) {
    entry.subrace = races
      .get(race)
      ?.subraces.find(
        (s) => !originBlock({ race, subrace: s.slug }, other, races)
      )?.slug;
  }
  const next: (TOriginDraft | null)[] = [...slots];
  next[side] = entry;
  return withOrigins(
    choice,
    next.filter((item): item is TOriginDraft => !!item)
  );
}
