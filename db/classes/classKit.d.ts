import type { AttributeKey } from '../../lib/stats';

/**
 * The class "kit" (classes 2.0): everything a class grants, structured. Generic
 * on purpose; nothing here is specific to one class. A value the source did not
 * settle is ABSENT and listed in `pending`, never zero or empty.
 */

export type TKitStatus = 'draft' | 'pending' | 'published' | 'reserved';

export interface IKitPiece {
  status: TKitStatus;
  /** Editorial trail ("P95"); not a database id. */
  ref?: string;
  pending: string[];
}

export interface IKitTable {
  head: string[];
  rows: string[][];
}

export interface IKitImage {
  /** Where the art came from. */
  sourceUrl: string;
  /** What the app should show: an uploaded image, or `sourceUrl` while not. */
  url: string;
  imageId?: string;
  alt: string;
}

export interface IKitRace {
  race: string;
  subrace?: string;
}

export type TKitSize =
  | 'tiny'
  | 'small'
  | 'medium'
  | 'large'
  | 'huge'
  | 'gargantuan';

export type IKitRequirement =
  | {
      kind: 'race';
      anyOf: IKitRace[];
      /** A mixed sheet only qualifies through its dominant heritage. */
      mestico: 'dominant';
    }
  | { kind: 'level'; min: number }
  | { kind: 'archetype'; id: string }
  | { kind: 'power'; id: string }
  | {
      kind: 'choice';
      set: string;
      anyOf?: string[];
      /**
       * Only Orders of this channeling affinity meet it; `anyOf` is filled
       * from the catalog when the kit is loaded.
       */
      affinity?: 'sagrada' | 'sombria';
      /** Said when it is not met, instead of naming the set. */
      text?: string;
    }
  /**
   * Natural size category of the race, inclusive. Locks only when the race
   * states a category; otherwise it warns and the staff decides.
   */
  | { kind: 'size'; min?: TKitSize; max?: TKitSize; text: string }
  /** Informative only: never locks anything. */
  | { kind: 'text'; text: string };

export interface IKitCost {
  /** The cost as the document writes it. */
  text: string;
  resource?: string;
  /** Absent when the amount is variable or only the text says it. */
  amount?: number;
  /** While in this stance, this amount replaces `amount`. */
  stance?: { id: string; amount: number };
}

/** Another value of a limit, and what brings it. */
export interface IKitLimitVariation {
  max: number;
  /** From this level on. */
  level?: number;
  /** The ability that widens the limit. */
  powerId?: string;
  /** The condition it holds under ("durante a suprema"). */
  when?: string;
}

export interface IKitLimit {
  max: number;
  per:
    | 'own-turn'
    /** From the start of an own turn to the start of the next one. */
    | 'own-turn-cycle'
    /** Any turn, other creatures' included. */
    | 'turn'
    | 'round'
    | 'combat'
    | 'scene'
    | 'short-or-long-rest'
    | 'long-rest'
    | 'target-per-combat'
    | 'target-per-scene'
    /** Per activation of the ability or effect it works on. */
    | 'activation'
    | 'interval'
    | 'incorporation'
    /** None of the above: `label` names it and `reset` says when it restarts. */
    | 'custom';
  /** Only with `custom`: the period as it reads ("por assalto"). */
  label?: string;
  /** Only with `custom`: what restarts it, after "uma vez por assalto". */
  reset?: string;
  /**
   * The part of the ability the limit restricts ("dano adicional"). Absent =
   * the use of the whole ability.
   */
  appliesTo?: string;
  variations?: IKitLimitVariation[];
}

export type TKitActivationKind =
  | 'standard'
  | 'bonus'
  | 'reaction'
  | 'movement'
  /** Spends the four action resources. */
  | 'full'
  /** Spends the two or more resources in `resources`. */
  | 'combined'
  | 'passive'
  /** A chosen effect after a trigger, spending no action. */
  | 'conditional'
  /** A chosen effect with no specific trigger, spending no action. */
  | 'free'
  | 'narrative';

export type TKitActionResource = 'standard' | 'bonus' | 'reaction' | 'movement';

/** The action an ability spends. Energy and ammunition are `costs`. */
export interface IKitActivation {
  kind: TKitActivationKind;
  resources?: TKitActionResource[];
  /** The part this entry is about: "benefício automático", "Guardião"... */
  note?: string;
  /** This part's own event, when the parts have different ones. */
  trigger?: string;
}

/**
 * How an ability is classified. All absent = no activation defined; kits that
 * predate a field stay valid.
 */
export interface IKitClassification {
  activations?: IKitActivation[];
  /**
   * How several entries relate: 'or' are alternatives, 'and' are separate
   * parts of the ability. Absent means 'or'. Neither is the Ação Combinada,
   * which is one entry spending several resources together.
   */
  activationMode?: 'or' | 'and';
  /**
   * What the activation depends on ("divindade"). `activations` then lists the
   * possible ones, or is absent.
   */
  activationVariesBy?: string;
  /** A characteristic (exclusive resource, evolution): never activated. */
  feature?: boolean;
}

export type TKitPowerOrigin =
  | 'base'
  | 'archetype'
  | 'general'
  | 'exclusive'
  | 'shared';

export interface IKitPower extends IKitPiece, IKitClassification {
  /** Stable across imports (matched by `ref`). */
  id: string;
  name: string;
  origin: TKitPowerOrigin;
  level?: number;
  archetypeId?: string;
  tags: string[];
  type?: string;
  /** The event needed to use it; never an action by itself. */
  trigger?: string;
  duration?: string;
  range?: string;
  /** A limit that `limits` has no period for, literal. */
  limitNote?: string;
  costs: IKitCost[];
  summary?: string;
  /** Literal text; `[[tabela:N]]` marks where `tables[N]` was. */
  description: string;
  tables?: IKitTable[];
  limits?: IKitLimit[];
  requires?: IKitRequirement[];
  /**
   * Extra technique slots this ability gives, at its own level, for general
   * techniques only. The table gives no slot of its own at that level.
   */
  generalPicks?: number;
  /** Ids of the powers this one upgrades or changes. */
  improves?: string[];
  repeatable?: { distinctChoice: boolean };
  /**
   * Also learnable by retraining into an older slot, once the character (not
   * the slot) reaches the power's level.
   */
  retrainByLevel?: boolean;
  /**
   * The power is resolved against the archetype's save DC. Absent = the draft
   * has no list, and the sheet reads the text.
   */
  usesDc?: boolean;
}

export interface IKitProfile {
  offense: number;
  resistance: number;
  control: number;
  mobility: number;
  protection: number;
}

/** An energy die of the class or of an archetype, from a level on. */
export interface IKitEnergyRule {
  pool: 'chi' | 'mana';
  /** As `energyDie`: "d12". */
  die: string;
  attribute: AttributeKey;
  fromLevel: number;
}

/**
 * Faith pool of the class: `base` + one point per `levelsPerPoint` class levels
 * + the attribute modifier, at least `min`; `bonuses` come on top of that.
 */
export interface IKitFaithRule {
  attribute: AttributeKey;
  base: number;
  levelsPerPoint: number;
  min: number;
  /** Techniques that raise the maximum while they hold a slot. */
  bonuses?: { powerId: string; amount: number }[];
}

/** How a class or archetype casts: individual known spells paid with Mana. */
export interface IKitCastingRule {
  attribute: AttributeKey;
  /** By level, the highest circle open (0 = cantrips). */
  circles: { fromLevel: number; maxCircle: number }[];
  /** Only spells of this classification may be learned. */
  only?: 'protection';
  /** Reference Mana cost by circle, for spells written by hand. */
  referenceCosts?: number[];
  /** Only the spells linked to the class may be learned. */
  list?: 'class';
  /**
   * How many spells are known. Level 1: `cantrips` of circle 0 and `spells` +
   * the attribute modifier (min 1) above it; each later level adds `perLevel`
   * of any open circle. Absent = no limit.
   */
  known?: { cantrips: number; spells: number; perLevel: number };
}

export interface IKitWeaponClause {
  /** Values of the catalog's weapon "Categoria" column. */
  training?: string[];
  /** Category slugs. */
  categories?: string[];
  /** Catalog property names, parentheses left out. */
  properties?: string[];
  /** Melee weapons used with one hand, exotic ones left out. */
  oneHandedMelee?: boolean;
}

/** Which catalog weapons a grant covers. */
export interface IKitWeaponMatch {
  /** Category slugs covered whole. */
  categories: string[];
  /** Broader categories where only items with `word` in the name count. */
  named?: { categories: string[]; word: string };
  /** Any clause covers the weapon; inside one, every field must hold. */
  clauses?: IKitWeaponClause[];
  /** Takes away instead of giving: see `IKitWeaponRestriction`. */
  restricts?: IKitWeaponRestriction;
}

/**
 * Catalog weapons the class proficiency text does not reach: only an express
 * grant (or the staff) makes the sheet proficient with them.
 */
export interface IKitWeaponRestriction {
  /** Category slugs the restriction applies to. */
  categories: string[];
  /** Catalog weapon properties, any of which restricts ("Pesada"). */
  properties: string[];
}

/**
 * A proficiency an archetype ability gives. It is never stored on the sheet:
 * it is derived from the archetype and level the sheet has now.
 */
export interface IKitProficiencyGrant {
  /** Ability that states it; its level is when the grant starts. */
  powerId: string;
  /** A skill: proficiency, or specialization when already proficient. */
  skill?: string;
  /** Otherwise a line of the sheet's proficiency lists. */
  list?: { field: 'weapons' | 'armor' | 'tools'; label: string };
  weapons?: IKitWeaponMatch;
}

export interface IKitArchetype extends IKitPiece {
  id: string;
  /** Editorial number, kept even around reserved slots. */
  index: string;
  name: string;
  image?: IKitImage;
  roles: string[];
  quote?: string;
  description: string[];
  profile: IKitProfile | null;
  profileNote?: string;
  /** Save DC line, literal. */
  dc?: string;
  /** Availability cell of the overview table, literal. */
  availability?: string;
  requires: IKitRequirement[];
  notes: string[];
  energy?: IKitEnergyRule[];
  casting?: IKitCastingRule;
  proficiencies?: IKitProficiencyGrant[];
  /** Replaces the class's Hit Die on every level while the archetype is held. */
  hitDie?: string;
}

export interface IKitLevel extends IKitPiece {
  level: number;
  proficiencyBonus?: number;
  techniquePicks: number;
  archetypeMilestone: boolean;
  abilityScorePoints: number;
  generalTalents: number;
  /** Base class gains, literal; absent when the level grants none. */
  baseAbilities?: string;
  /** Edited on screen: shown to players whatever else is pending in the row. */
  summarySettled?: boolean;
}

export interface IKitStance extends IKitPiece {
  id: string;
  name: string;
  summary: string;
}

export interface IKitChoiceSet extends IKitPiece {
  id: string;
  name: string;
  /** Absent = the whole class. */
  archetypeId?: string;
  /** Power that makes the choice (each time, for a repeatable one). */
  powerId?: string;
  /** How many options are picked at each level. */
  picks?: { level: number; count: number }[];
  picksFormula?: string;
  /** `of`: the parent options that offer it (loaded sets with `within`). */
  options: { id: string; name: string; of?: string[] }[];
  /**
   * The options come from the Pantheon when the kit is loaded
   * (`withDevotionOptions`); the stored list is empty.
   */
  optionsFrom?: 'deific-orders' | 'deity-domains' | 'favorite-weapons';
  /** Set whose held option decides which of these are offered. */
  within?: string;
  /** Set whose held options cannot be taken here. */
  distinctFrom?: string;
  /** Loaded: name of each parent option, for "Não é oferecido por X". */
  ofNames?: Record<string, string>;
  freeText?: boolean;
  /**
   * The option taken in the technique is a skill: proficiency, or
   * specialization when already proficient. Derived, never stored.
   */
  grantsSkill?: boolean;
  /**
   * Class set this archetype set stands in for: with the archetype, the choice
   * made there gives nothing and meets no requirement.
   */
  replaces?: string;
  /**
   * Level from which the sheet holds every option of this archetype set, with
   * nothing left to choose. Derived, never stored.
   */
  learnsAllAt?: number;
  /** Set whose held options are the only ones this one may take. */
  masteredIn?: string;
}

export interface IKitResource extends IKitPiece {
  id: string;
  name: string;
  archetypeId?: string;
  min?: number;
  max?: number;
  minFormula?: string;
  maxFormula?: string;
}

/** One free item of the starting equipment: what may be taken and where it goes. */
export interface IKitStartingGrant {
  id: string;
  label: string;
  slot: 'hand' | 'offhand' | 'torso';
  tier: string;
  /** Any of these: an item kind of the catalog, narrowed by category slugs. */
  from: {
    kind: 'weapon' | 'shield' | 'armor';
    categories?: string[];
    /** Accepted values of the catalog's weapon "Categoria" column. */
    training?: string[];
    /** Melee weapons used with one hand, exotic ones left out. */
    oneHandedMelee?: boolean;
  }[];
  /**
   * Alternatives with no catalog entry, taken instead of the item and written
   * on the sheet by name.
   */
  byName?: string[];
  /** Catalog item names left out. */
  except?: string[];
  /** Items with any of these catalog properties are left out. */
  withoutProperties?: string[];
  /** May be declined, with nothing given in its place. */
  optional?: boolean;
}

/** A thing the class gives as one of several, each written by name. */
export interface IKitExtraChoice {
  id: string;
  label: string;
  options: string[];
}

/** What a level 1 sheet of the class receives and picks at creation. */
export interface IKitCreation {
  savingThrows: { fixed: AttributeKey[]; choose: AttributeKey[] };
  skills: { count: number; list: string[] };
  equipment: {
    grants: IKitStartingGrant[];
    /** Granted things with no catalog entry, written on the sheet by name. */
    extras: string[];
    extraChoices?: IKitExtraChoice[];
  };
  /** Fixed starting Gil, never rolled. */
  gil: number;
}

/** Class rules that change the combat numbers of the sheet. */
export interface IKitCombat {
  restrictedWeapons?: IKitWeaponRestriction;
  /** Weapons the class itself is proficient with. */
  weaponProficiency?: { clauses: IKitWeaponClause[] };
  /** AC with no armor and no shield: 10 + the attribute chosen in `setId`. */
  unarmored?: {
    powerId: string;
    setId: string;
    /** A technique that unlocks another formula, adding `attributes`. */
    integrated?: { powerId: string; attributes: AttributeKey[] };
  };
  /** Unarmed dice by level, also usable with the class's body weapons. */
  martialArts?: {
    powerId: string;
    dice: { fromLevel: number; dice: string }[];
    /** Catalog category slugs the names below are looked up in. */
    categories: string[];
    /** Body weapons: the martial dice may stand in for their own. */
    bodyWeapons: string[];
    /** Class weapons that keep their own dice. */
    weapons: string[];
  };
}

export interface IKitNote {
  section: string;
  text: string;
}

export interface IClassKit {
  slug: string;
  name: string;
  status: TKitStatus;
  docVersion?: string;
  classType?: string;
  roles: string[];
  resourceLabel?: string;
  image?: IKitImage;
  description: string[];
  identity?: string;
  /** Set only by an on-screen edit; wins over the one derived from `identity`. */
  shortDescription?: string;
  hitDie?: string;
  energyDie?: string;
  info: { label: string; value: string; pending: string[] }[];
  creation?: IKitCreation;
  /** First level at which an archetype may be chosen. */
  archetypeLevel?: number;
  progression: IKitLevel[];
  stances: IKitStance[];
  stanceSwitch?: { text: string; type?: string };
  sharedRules: string[];
  /** Recovered fragments, kept for reference only: never offered as powers. */
  fragments: { ref: string; text: string }[];
  archetypes: IKitArchetype[];
  powers: IKitPower[];
  combat?: IKitCombat;
  /** The class's own reserves; an archetype rule of the same pool wins. */
  energy?: IKitEnergyRule[];
  /** The class casts; an archetype's own rule wins. */
  casting?: IKitCastingRule;
  faith?: IKitFaithRule;
  choiceSets: IKitChoiceSet[];
  resources: IKitResource[];
  notes: IKitNote[];
}
