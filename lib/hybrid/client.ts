/** What the server sends the browser about a point-based mixed choice. */

import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../../db/citizens/citizen.d';
import type { IHybridRow } from '../../db/hybridMatrix/hybridRow.d';
import type { IGrantEntry, ISpeedSpec } from '../raceRules';
import type { IHybridIssue, THybridVia } from './rules';

export interface IHybridContext {
  points: number;
  spent: number;
  origins: {
    /** Origin key (`lib/hybrid/origins`). */
    key: string;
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
    origin?: string;
    via: THybridVia;
    effective: boolean;
    pendingAnatomy: boolean;
  }[];
  offers: {
    ref: ICitizenRaceTraitRef;
    origin: string;
    dominant: boolean;
    cost: number | null;
    blocked?: string;
    bought: boolean;
    /** Names of the traits it needs, or 'voo' / 'asas'. */
    requires?: string[];
  }[];
  issues: IHybridIssue[];
}

/**
 * A matrix row as the builder gets it: cost, eligibility, requirements and
 * what the numbers are computed from. No source id or anything else.
 */
export type TClientHybridRow = Omit<IHybridRow, 'id'>;

const CLIENT_ROW_FIELDS = [
  'race',
  'subrace',
  'trait',
  'cls',
  'strong',
  'onlySubraces',
  'requires',
  'flags',
  'speed',
  'optionSpeed',
  'baseWalk',
  'grants',
] as const satisfies readonly (keyof TClientHybridRow)[];

/** An allow list, so a new column never reaches the browser by accident. */
export const toClientRow = (row: IHybridRow): TClientHybridRow =>
  Object.fromEntries(
    CLIENT_ROW_FIELDS.flatMap((field) =>
      row[field] === undefined || row[field] === null
        ? []
        : [[field, row[field]]]
    )
  ) as unknown as TClientHybridRow;

/**
 * The races whose rows the builder needs: at most two origins, the picked ones
 * or else the stored ones, plus where the staff granted from.
 */
export const builderRaces = (
  choice: ICitizenRaceChoice | undefined,
  origins?: string[]
): string[] => [
  ...new Set([
    ...(origins ?? choice?.parents ?? []).slice(0, 2),
    ...(choice?.staffTraits ?? []).map((ref) => ref.race),
  ]),
];

/** Shown to a player when the mixed race has no point budget to build with. */
export const MIXED_PAUSED_MESSAGE =
  'Mestiço pausado no momento. Fale com a staff.';

/** What decides the mixed rules; used to tell whether a choice changed. */
export const hybridRuleKey = (choice: ICitizenRaceChoice | undefined | null) =>
  JSON.stringify([
    choice?.parents ?? [],
    choice?.dominantParent ?? '',
    Object.entries(choice?.parentChoices ?? {})
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
      .map(([slug, p]) => [slug, p.subrace ?? '', p.lineage ?? '']),
    (choice?.hybridTraits ?? []).map((r) => [r.race, r.subrace ?? '', r.name]),
  ]);
