import type { IDefenses, ISenses } from '../creatures/creatures';
import type { IKitActivation, IKitLimit } from '../classes/classKit.d';
import type { IMonsterLevel } from '../monsters/monster';
import type { AttributeKey } from '../../lib/stats';

/** Source text of a formula ("6", "4 * nivel"). Results are never stored. */
export type TFormula = string;

export type TSummonStatus = 'draft' | 'published';

export type TSpeedMode = 'walk' | 'fly' | 'swim' | 'climb' | 'burrow';

export interface ISummonOrigin {
  classSlug: string;
  className: string;
  archetypeSlug?: string;
  archetypeName?: string;
  /** 1..20 */
  unlockLevel?: number;
}

export interface ISummonSheet {
  size: string;
  area: string;
  stats: Partial<Record<AttributeKey, TFormula>>;
  hp: { formula: TFormula; note?: string };
  ac: { formula: TFormula; note?: string };
  speed: Partial<Record<TSpeedMode, TFormula>> & { note?: string };
  savingThrows: { attribute: AttributeKey; formula: TFormula }[];
  skills: { name: string; formula: TFormula }[];
  defenses: IDefenses;
  senses: ISenses;
  languages: string[];
}

export interface ISummonCost {
  resource: string;
  amount?: TFormula;
  text?: string;
}

export interface ISummonLimit {
  max: TFormula;
  per: IKitLimit['per'];
  label?: string;
  reset?: string;
  appliesTo?: string;
}

export interface ISummonUsage {
  activations?: IKitActivation[];
  activationMode?: 'or' | 'and';
  trigger?: string;
  costs?: ISummonCost[];
  limits?: ISummonLimit[];
}

/** A distance or count in meters or units. */
export interface IMeasure {
  formula?: TFormula;
  note?: string;
}

export interface ISummonDuration {
  formula?: TFormula;
  unit: 'round' | 'minute' | 'hour' | 'day' | 'custom';
  note?: string;
}

export interface ISummoning extends ISummonUsage {
  castRange?: IMeasure;
  maxDistance?: IMeasure;
  duration?: ISummonDuration;
  activeLimit?: IMeasure;
  requirements?: string;
  description?: string;
  /** How the creature is sent away. */
  dismissal?: string;
  /** Whose turn it acts on. */
  turn?: string;
  endsWhen?: string;
  resummon?: {
    afterDismissal?: string;
    afterDefeat?: string;
    recovery?: string;
  };
}

export type TSummonSection =
  | 'command'
  | 'trait'
  | 'action'
  | 'bonusAction'
  | 'reaction';

/** Who spends the action; 'none' = nobody does. */
export type TSummonActor = 'summoner' | 'summon' | 'none';

export interface ISummonValue {
  label: string;
  formula: TFormula;
  unit?: string;
}

export interface ISummonPower extends ISummonUsage {
  id: string;
  name: string;
  section: TSummonSection;
  actor: TSummonActor;
  level?: number;
  /** Absent = every form. */
  formIds?: string[];
  /** Only stored and shown to the staff. */
  classPowerId?: string;
  range?: string;
  duration?: string;
  target?: string;
  requirements?: string;
  summary?: string;
  description?: string;
  values?: ISummonValue[];
}

export interface ISummonForm {
  /** Stable; links point to it. */
  id: string;
  name: string;
  level?: number;
  image?: string;
  description?: string;
  /** An absent group is inherited from the previous form. */
  sheet: Partial<ISummonSheet>;
  /** An absent field is inherited from the previous form, then the species. */
  summoning?: Partial<ISummoning>;
}

export interface ISummonLevel extends IMonsterLevel {
  title?: string;
  pending?: boolean;
}

export interface ISummon {
  /** Immutable. */
  slug: string;
  name: string;
  status: TSummonStatus;
  title?: string;
  family?: string;
  nature?: string;
  element?: string;
  role?: string;
  icon?: string;
  summary?: string;
  description?: string;
  origin?: ISummonOrigin;
  summoning?: ISummoning;
  /** At least one; the first is the initial form. */
  forms: ISummonForm[];
  powers: ISummonPower[];
  levels: ISummonLevel[];
  createdAt?: Date;
  updatedAt?: Date;
}

/** Which parts of the origin exist in the class catalog. Staff only. */
export interface ISummonOriginStatus {
  classRegistered: boolean;
  /** Absent when the origin names no archetype. */
  archetypeRegistered?: boolean;
  /** Absent like `archetypeRegistered`. Readers lose the name unless false. */
  archetypeReserved?: boolean;
}

/** A species as the API returns it. */
export interface ISummonView extends ISummon {
  _id: string;
  originStatus?: ISummonOriginStatus;
  /** Links per form id. Staff only. */
  formUsage?: Record<string, number>;
}
