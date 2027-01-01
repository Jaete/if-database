/** Group of the opening post of the forum topic. */
export type TDeityCategory = 'maior' | 'antigo' | 'novo';

/**
 * Lore block, in the order of the post. `text` is game text: paragraphs split
 * by a blank line, `**bold**` as on the forum.
 */
export interface IDeitySection {
  key: string;
  title: string;
  text: string;
  /** Raças and Classes belong under Seguidores. */
  sub?: boolean;
}

/**
 * A mention of another deity. It is a name reference, registered or not: the
 * slug only resolves when that deity exists.
 */
export interface IDeityRef {
  name: string;
  slug: string;
  note?: string;
}

export interface IDeityRelations {
  /** The line as written, including "Nenhuma (mas ...)". */
  text: string;
  refs: IDeityRef[];
}

export interface IDeityDomain {
  /** As written in the post. */
  label: string;
  /** Canonical domain slug; absent when the label does not resolve. */
  slug?: string;
}

/**
 * Open to devotees of any class. Text imported from the forum is legacy and has
 * no mechanical activation until approved for 2.0.
 */
export interface IDivineTrait {
  name: string;
  /** Flavour text; holds everything when the post does not mark the effect. */
  text: string;
  effect: string;
  legacy: boolean;
  needsReview: boolean;
}

/** Grammatical gender the post uses for the deity. */
export type TDeityGender = 'f' | 'm';

export default interface IDeity {
  slug: string;
  name: string;
  /** "o guardião", "a fúria"... */
  epithet?: string;
  image?: string;
  /** Reduced local copy of `image`; `from` is the address it was made from. */
  art?: { src: string; from: string };
  summary: string;
  category: TDeityCategory;
  /** Absent when the post does not settle it. */
  gender?: TDeityGender;
  sections: IDeitySection[];

  powerLevel?: string;
  tendency?: string;
  plane?: string;
  titles: string[];
  portfolio: string[];
  allies: IDeityRelations;
  rivals: IDeityRelations;
  artifact?: string;
  sacredGem?: string;
  sacredColor?: string;
  sacredMonth?: string;
  sacredSymbol?: string;
  element?: string;

  divineTrait?: IDivineTrait;
  domains: IDeityDomain[];
  subdomains: string[];
  favoriteWeapons: string[];
  orderName?: string;

  /** Forum post the record came from. */
  sourcePostId?: number;
  /** Hash of what the importer last wrote; see `services/importGuard`. */
  importHash?: string;
}
