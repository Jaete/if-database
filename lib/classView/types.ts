import type {
  CatalogKind,
  IClassDomain,
  IDivineOrder,
  IRelationGroup,
} from '../../db/classes/class.d';
import type {
  IKitActivation,
  IKitCost,
  IKitLimit,
  IKitLimitVariation,
  IKitProfile,
  IKitRequirement,
  TKitStatus,
} from '../../db/classes/classKit.d';

/**
 * The one read contract of a class, whatever its edition. `staff` blocks,
 * reserved slots and editorial codes exist only when the adapter was asked for
 * a staff view: nothing here is meant to be hidden by the client.
 */

export interface IClassViewStaffPiece {
  status: TKitStatus;
  /** Editorial code ("P95"). */
  ref?: string;
  pending: string[];
  notes?: string[];
  /** Powers only: the costs one by one, for the staff form. */
  costs?: IKitCost[];
}

export interface IClassViewTable {
  head: string[];
  rows: string[][];
}

/** An on-screen edit of a 2.0 class (staff only). */
export interface IClassViewEdit {
  /** `class`, `archetype:<id>` or `power:<id>`. */
  target: string;
  field: string;
  value: string;
  by: string;
  /** ISO date. */
  at: string;
  /** What the published document says; what a revert brings back. */
  documentValue: string;
  /** The piece is no longer in the document: stored, not shown. */
  orphan?: boolean;
}

export interface IClassViewImage {
  url: string;
  alt: string;
}

export interface IClassViewFact {
  label: string;
  value: string;
  staff?: { pending: string[] };
}

export type TClassViewOrigin =
  | 'base'
  | 'archetype'
  | 'general'
  | 'exclusive'
  | 'shared'
  | 'talent'
  | 'list';

/** A kit limit with the widening ability named. */
export type IClassViewLimit = Omit<IKitLimit, 'variations'> & {
  variations?: (IKitLimitVariation & { powerName?: string })[];
};

/** An ability, technique, shared rule, class talent or list item. */
export interface IClassViewPower {
  id: string;
  name: string;
  /** Unit of choice: granted, picked (technique/talent/item) or a rule. */
  kind: 'ability' | 'technique' | 'rule' | 'talent' | 'item';
  origin: TClassViewOrigin;
  level?: number;
  /** "Reação", "Passiva"...; absent when the source does not say. */
  actionType?: string;
  cost?: string;
  /** As `IKitClassification`; present, they win over `actionType`. */
  activations?: IKitActivation[];
  activationMode?: 'or' | 'and';
  activationVariesBy?: string;
  feature?: boolean;
  trigger?: string;
  duration?: string;
  range?: string;
  limitNote?: string;
  tags: string[];
  /** Readable requirements. */
  requirements: string[];
  requires?: IKitRequirement[];
  summary?: string;
  /** Literal text; `[[tabela:N]]` marks where `tables[N]` goes. */
  description: string;
  tables: IClassViewTable[];
  limits?: IClassViewLimit[];
  repeatable?: { distinctChoice: boolean };
  improves: { id: string; name: string }[];
  /** Talent list it belongs to (edition 1). */
  group?: string;
  /** How that list is unlocked, literal. */
  groupNote?: string;
  /** Grimoire slug, when a list item is a spell. */
  spell?: string;
  /** Grimoire spells only. */
  schools?: string[];
  functions?: string[];
  staff?: IClassViewStaffPiece;
}

export interface IClassViewChoice {
  id: string;
  name: string;
  /** Power that makes the choice. */
  powerId?: string;
  picks?: { level: number; count: number }[];
  picksFormula?: string;
  options: { id: string; name: string }[];
  freeText?: boolean;
  staff?: IClassViewStaffPiece;
}

export interface IClassViewEligibility {
  /**
   * `open`: anyone; `restricted`: depends on the character (see `reason`);
   * `closed`: nobody can take it now.
   */
  status: 'open' | 'restricted' | 'closed';
  reason?: string;
}

export interface IClassViewArchetype {
  id: string;
  index?: string;
  name: string;
  image?: IClassViewImage;
  roles: string[];
  quote?: string;
  description: string[];
  /** 1 to 5 per axis; null when the class does not rate it. */
  profile: IKitProfile | null;
  profileNote?: string;
  requirementText?: string;
  requires: IKitRequirement[];
  eligibility: IClassViewEligibility;
  dc?: string;
  abilities: IClassViewPower[];
  sharedRules: IClassViewPower[];
  choices: IClassViewChoice[];
  /** Exclusive techniques. */
  techniques: IClassViewPower[];
  /** Vaga kept for later (staff only). */
  reserved?: boolean;
  staff?: IClassViewStaffPiece;
}

export interface IClassViewGain {
  /** One option = granted; two or more = pick one. */
  options: {
    label: string;
    powerId?: string;
    requiresPrerequisite?: boolean;
  }[];
}

export interface IClassViewLevel {
  level: number;
  proficiencyBonus?: number;
  /** Base class gains as literal text (edition 2). */
  summary?: string;
  gains: IClassViewGain[];
  /** Technique slots granted at this level. */
  techniquePicks: number;
  archetypeMilestone: boolean;
  abilityScorePoints: number;
  /** Edition 1: the attribute points are an alternative to the talent. */
  abilityScoreOrTalent: boolean;
  talents: { general: number; classOnly: number; orArchetype: boolean };
  magic?: {
    cantripsKnown?: number;
    spellSlots?: number[];
    /** The cell as the forum wrote it. */
    slotsRaw?: string;
  };
  /** Class specific columns, by original label. */
  columns: Record<string, string>;
  staff?: IClassViewStaffPiece;
}

export interface IClassViewList {
  id: string;
  name: string;
  kind?: CatalogKind;
  icon?: string;
  description?: string;
  items: IClassViewPower[];
  groupA?: IRelationGroup;
  groupB?: IRelationGroup;
  pickable?: boolean;
  requiresArchetype?: string;
  /** Synthesized from the grimoire: not part of the kit, never editable. */
  linked?: boolean;
}

export interface IClassViewHeader {
  slug: string;
  name: string;
  image?: IClassViewImage;
  roles: string[];
  tagline?: string;
  presentation: string[];
  hitDie?: string;
  hpAtFirstLevel?: string;
  hpPerLevel?: string;
  energy?: { die: string; resource?: string };
  attributes?: string;
  proficiencies: IClassViewFact[];
  equipment: string[];
  /** Other facts (starting gil, resources...). */
  facts: IClassViewFact[];
  selectable: boolean;
  unavailableReason?: string;
  isUnique: boolean;
}

export interface IClassView {
  edition: 1 | 2;
  /** The class follows a deity; `powerId` is where it is chosen. */
  devotion?: { powerId?: string };
  header: IClassViewHeader;
  /** First level at which an archetype may be chosen. */
  archetypeLevel?: number;
  progression: IClassViewLevel[];
  stances: {
    id: string;
    name: string;
    summary: string;
    staff?: IClassViewStaffPiece;
  }[];
  stanceSwitch?: { text: string; type?: string };
  sharedRules: string[];
  archetypes: IClassViewArchetype[];
  /** Base class abilities. */
  abilities: IClassViewPower[];
  /** Class-wide shared rules. */
  rules: IClassViewPower[];
  /** General techniques. */
  techniques: IClassViewPower[];
  talents: IClassViewPower[];
  choices: IClassViewChoice[];
  lists: IClassViewList[];
  orders: IDivineOrder[];
  domains: IClassDomain[];
  spellcastingAbility?: string;
  staff?: {
    status: TKitStatus;
    docVersion?: string;
    supersededBy?: string;
    pendings: { target: string; text: string }[];
    notes: { section: string; text: string }[];
    /** What the in-place forms open with, by edit target and field. */
    values?: Record<string, Record<string, string>>;
    edits?: IClassViewEdit[];
    cardImage?: string;
    shortDescription?: string;
    hpAtFirstLevel?: string;
    hpPerLevel?: string;
    aliases?: string[];
  };
}

/** What the class document says about being taken by new sheets. */
export interface IClassAvailability {
  edition?: number;
  selectable?: boolean;
  unavailableReason?: string;
  supersededBy?: string;
}
