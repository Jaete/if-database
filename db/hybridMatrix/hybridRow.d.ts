/**
 * Hybrid heritage classification of one racial trait.
 *
 * The data is confidential: it lives only in this collection, loaded by
 * scripts/loadHybridMatrix.ts from gitignored files. Never hardcode rows.
 */

export type THybridClass = 'C' | 'S' | 'R' | 'A';

export type THybridStrong =
  | 'yes'
  | 'no'
  | 'conditional'
  | 'limitation'
  | 'structural'
  | 'pending'
  | 'unique';

export type THybridFlag =
  'hpPerLevel' | 'extraDamage' | 'anatomy' | 'pendingMagic';

/** Same shape as a sheet's trait reference. */
export interface IHybridTraitRef {
  race: string;
  /** Sub-race slug, or `evolucao:<slug>`; absent for shared traits. */
  subrace?: string;
  name: string;
}

/** Another trait, any flight, or wings. */
export type THybridRequirement = IHybridTraitRef | 'voo' | 'asas';

export interface IHybridSpeed {
  walk?: number;
  fly?: number;
  swim?: number;
  climb?: number;
  burrow?: number;
}

export interface IHybridRow {
  /** Id in the source document, only for checking. */
  id: string;
  race: string;
  subrace?: string;
  /** Exact trait name in the race document. */
  trait: string;
  cls: THybridClass;
  strong: THybridStrong;
  /** A shared trait that only these sub-races have. */
  onlySubraces?: string[];
  requires?: THybridRequirement[];
  flags?: THybridFlag[];
  speed?: IHybridSpeed;
  /** Speed that depends on the option chosen in the trait, by option name. */
  optionSpeed?: Record<string, IHybridSpeed>;
  /** Walking speed when this sub-race is dominant and lacks this trait. */
  baseWalk?: number;
  /** `parseCreationGrants` notation. */
  grants?: string;
}
