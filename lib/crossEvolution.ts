// Cross-race evolutions: what a sheet stores, what may leave the server and
// what the evolution adds. Pure. The content itself lives in the database.

import { parseBonusOverride } from './raceRules';
import type { AttributeKey } from './stats';
import type { IOriginCity, Sex } from './originCities';

export type EvolutionBonus = Partial<Record<AttributeKey, number>>;

/** `originCity` of a sheet; `name` is added on read, never stored. */
export interface ISheetOriginCity {
  slug: string;
  by: 'roll' | 'staff' | 'choice';
  name?: string;
}

/** `crossEvolution` of a sheet: absent = undecided, `slug: null` = refused. */
export interface ISheetCrossEvolution {
  slug: string | null;
  by: 'offer' | 'staff';
}

/** Everything about an evolution except its trigger. */
export interface ICrossEvolutionPublic {
  slug: string;
  name: string;
  plural?: string;
  epithet?: string;
  image?: string;
  history?: string;
  facts: { label: string; value: string }[];
  traits: { name: string; description: string }[];
  abilityBonusOverride?: string;
  unarmedDice?: string;
}

export interface ICrossEvolutionTrigger {
  origin: string;
  sex: Sex;
}

export interface ICrossEvolution extends ICrossEvolutionPublic {
  trigger?: ICrossEvolutionTrigger;
}

/** What the sheet read resolves for an accepted or granted evolution. */
export type ISheetEvolution = Pick<
  ICrossEvolutionPublic,
  'slug' | 'name' | 'plural' | 'image' | 'unarmedDice'
>;

/** Built field by field: `trigger` must never reach a client. */
export function toPublicEvolution(
  doc: ICrossEvolutionPublic
): ICrossEvolutionPublic {
  return {
    slug: doc.slug,
    name: doc.name,
    plural: doc.plural,
    epithet: doc.epithet,
    image: doc.image,
    history: doc.history,
    facts: (doc.facts ?? []).map(({ label, value }) => ({ label, value })),
    traits: (doc.traits ?? []).map(({ name, description }) => ({
      name,
      description,
    })),
    abilityBonusOverride: doc.abilityBonusOverride,
    unarmedDice: doc.unarmedDice,
  };
}

export const evolutionBonusOf = (
  evolution?: Pick<ICrossEvolutionPublic, 'abilityBonusOverride'> | null
): EvolutionBonus => ({
  ...parseBonusOverride(evolution?.abilityBonusOverride)?.fixed,
});

/**
 * The offer comes only from the ROLL (a city the player picks or the staff sets
 * opens none), and a later sex correction opens none either.
 */
export const offerApplies = (
  sheet: { sex?: unknown; originCity?: ISheetOriginCity },
  evolution: Pick<ICrossEvolution, 'trigger'>
): boolean =>
  !!evolution.trigger &&
  sheet.originCity?.by === 'roll' &&
  sheet.originCity.slug === evolution.trigger.origin &&
  sheet.sex === evolution.trigger.sex;

/** A refusal is only for the owner and the staff. */
export function hideRefusal<T extends object | null>(doc: T): T {
  const stored = (doc as { crossEvolution?: ISheetCrossEvolution } | null)
    ?.crossEvolution;
  if (!stored || stored.slug) return doc;
  const copy = { ...(doc as object) } as {
    crossEvolution?: ISheetCrossEvolution;
  };
  delete copy.crossEvolution;
  return copy as T;
}

/** The creation screens' view of the origin step (`getCreation().origin`). */
export interface IOriginView {
  /** This sheet rolls its origin (new sheets and marked drafts). */
  required: boolean;
  /** The staff removed the rolled city: there is nothing to roll or miss. */
  cleared: boolean;
  sex: Sex | null;
  /** The player can no longer change the sex (the origin was rolled). */
  sexLocked: boolean;
  city: (IOriginCity & { by: ISheetOriginCity['by'] }) | null;
  roll: {
    rollId: string;
    face: number;
    sex: Sex;
    city: IOriginCity;
    at: string;
    byUsername: string;
  } | null;
  /** Set while the roll gives this sheet an offer, answered or not. */
  offer: { evolution: ICrossEvolutionPublic; bonus: EvolutionBonus } | null;
  /** The offer is waiting for an answer: the sheet cannot be submitted. */
  pending: boolean;
  decision: {
    status: 'accepted' | 'refused';
    by: 'offer' | 'staff';
    evolution: ICrossEvolutionPublic | null;
  } | null;
  /** Bonus in force (accepted or granted); feed it to `attributeTotals`. */
  bonus: EvolutionBonus;
}
