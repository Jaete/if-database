/**
 * The two origins of a mixed choice and their keys. The same race may be both
 * (two sub-races of it), so `parentChoices` and `dominantParent` are keyed by
 * origin key: the race slug, and a suffixed one for its second occurrence.
 * Nothing outside this file builds or parses those keys.
 */

import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';

export interface IOriginEntry {
  key: string;
  race: string;
  subrace?: string;
  lineage?: string;
  dominant: boolean;
}

/** An entry to be written back; its key is derived from the order. */
export type TOriginDraft = Omit<IOriginEntry, 'key' | 'dominant'> & {
  dominant?: boolean;
};

const keysOf = (parents: readonly string[]) => {
  const seen = new Map<string, number>();
  return parents.map((race) => {
    const n = (seen.get(race) ?? 0) + 1;
    seen.set(race, n);
    return n === 1 ? race : `${race}#${n}`;
  });
};

/** The origins of a choice, in the order of `parents`. */
export function originEntries(
  choice: ICitizenRaceChoice | undefined | null
): IOriginEntry[] {
  const parents = choice?.parents ?? [];
  return keysOf(parents).map((key, i) => {
    const { subrace, lineage } = choice?.parentChoices?.[key] ?? {};
    return {
      key,
      race: parents[i],
      ...(subrace ? { subrace } : {}),
      ...(lineage ? { lineage } : {}),
      dominant: choice?.dominantParent === key,
    };
  });
}

/**
 * The choice with these origins: `parents`, `parentChoices` and
 * `dominantParent` are rewritten together, since changing one origin may re-key
 * the other. The `key` of the entries received is ignored.
 */
export function withOrigins(
  choice: ICitizenRaceChoice,
  entries: readonly TOriginDraft[]
): ICitizenRaceChoice {
  const keys = keysOf(entries.map((e) => e.race));
  const out: ICitizenRaceChoice = { ...choice };
  delete out.parents;
  delete out.parentChoices;
  delete out.dominantParent;
  if (entries.length === 0) return out;
  out.parents = entries.map((e) => e.race);
  const picked = entries.flatMap(({ subrace, lineage }, i) =>
    subrace || lineage
      ? [
          [
            keys[i],
            {
              ...(subrace ? { subrace } : {}),
              ...(lineage ? { lineage } : {}),
            },
          ] as const,
        ]
      : []
  );
  if (picked.length > 0) out.parentChoices = Object.fromEntries(picked);
  const dominant = entries.findIndex((e) => e.dominant);
  if (dominant >= 0) out.dominantParent = keys[dominant];
  return out;
}

/**
 * What each origin is called, in the order received: the race's name, or the
 * sub-race's when both origins are the same race.
 */
export function originLabels(
  entries: readonly { race: string; subrace?: string }[],
  racesBySlug: ReadonlyMap<
    string,
    { name: string; subraces: readonly { slug: string; name: string }[] }
  >
): string[] {
  return entries.map(({ race, subrace }) => {
    const found = racesBySlug.get(race);
    const sub =
      entries.filter((e) => e.race === race).length > 1
        ? found?.subraces.find((s) => s.slug === subrace)
        : undefined;
    return sub?.name ?? found?.name ?? race;
  });
}
