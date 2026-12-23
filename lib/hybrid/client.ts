/** What the server sends the browser about a point-based mixed choice. */

import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../../db/citizens/citizen.d';
import type { IGrantEntry, ISpeedSpec } from '../raceRules';
import type { IHybridIssue, THybridVia } from './rules';

export interface IHybridContext {
  points: number;
  spent: number;
  origins: {
    slug: string;
    subrace?: string;
    lineage?: string;
    dominant: boolean;
  }[];
  grantEntries: IGrantEntry[];
  speed: ISpeedSpec;
  languages: string[];
  traits: {
    ref: ICitizenRaceTraitRef;
    via: THybridVia;
    effective: boolean;
    pendingAnatomy: boolean;
  }[];
  offers: {
    ref: ICitizenRaceTraitRef;
    dominant: boolean;
    cost: number | null;
    blocked?: string;
    bought: boolean;
    /** Names of the traits it needs, or 'voo' / 'asas'. */
    requires?: string[];
  }[];
  issues: IHybridIssue[];
}

/** Shown to a player while the mixed race is being remade. */
export const MIXED_PAUSED_MESSAGE =
  'Mestiço pausado: as regras estão sendo refeitas. Fale com a staff.';

/** What decides the mixed rules; used to tell whether a choice changed. */
export const hybridRuleKey = (choice: ICitizenRaceChoice | undefined | null) =>
  JSON.stringify([
    choice?.parents ?? [],
    choice?.dominantParent ?? '',
    Object.entries(choice?.parentChoices ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([slug, p]) => [slug, p.subrace ?? '', p.lineage ?? '']),
    (choice?.hybridTraits ?? []).map((r) => [r.race, r.subrace ?? '', r.name]),
  ]);
