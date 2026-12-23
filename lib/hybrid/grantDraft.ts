/**
 * What happens to the staff grants of a Mestiço when the sheet's draft leaves
 * the mix and comes back before saving. Pure.
 */

import type {
  ICitizenAbility,
  ICitizenRaceChoice,
} from '../../db/citizens/citizen.d';
import { matrixKey } from './matrix';

export interface IGrantAbility {
  name: string;
  option?: string;
  description?: string;
}

/** The name a kept grant is written with. */
const writtenName = ({ name, option }: IGrantAbility) =>
  option ? `${name} (${option})` : name;

/**
 * The abilities to write by hand so that the kept grants survive the race
 * switch. The derived racial entries don't count as having them: the server
 * drops those on write.
 */
export function keptGrantAbilities(
  abilities: ICitizenAbility[],
  grants: IGrantAbility[]
): ICitizenAbility[] {
  const have = new Set(
    abilities.filter((a) => a?.source !== 'race').map((a) => a?.name)
  );
  return grants
    .filter((g) => !have.has(g.name) && !have.has(writtenName(g)))
    .map((g) => ({ name: writtenName(g), description: g.description }));
}

/** A draft seeded from another race gets the saved grants back. */
export function restoreGrants(
  seed: ICitizenRaceChoice,
  saved: ICitizenRaceChoice
): ICitizenRaceChoice {
  const grants = saved.staffTraits ?? [];
  if (grants.length === 0) return seed;
  const keys = new Set(grants.map(matrixKey));
  const options = (saved.traitOptions ?? []).filter((o) =>
    keys.has(matrixKey(o.ref))
  );
  return {
    ...seed,
    staffTraits: grants,
    ...(options.length > 0 ? { traitOptions: options } : {}),
  };
}

/**
 * Takes back what `keptGrantAbilities` added to the draft. A stored entry has
 * an `_id`, and one typed by hand differs in name or text.
 */
export function withoutGrantAbilities(
  abilities: ICitizenAbility[],
  grants: IGrantAbility[]
): ICitizenAbility[] {
  return abilities.filter(
    (a) =>
      !a ||
      !!a.source ||
      '_id' in a ||
      !grants.some(
        (g) => a.name === writtenName(g) && a.description === g.description
      )
  );
}
