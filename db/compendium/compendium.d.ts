/**
 * Fields spells and talents share in the 2.0 system. All optional: records
 * that predate them stay valid. Nothing here is automated in combat yet.
 */
import type { AttributeKey } from '../../lib/stats';
import type {
  IKitClassification,
  IKitCost,
  IKitLimit,
  IKitRequirement,
} from '../classes/classKit';

/** Absent means published. */
export type TCompendiumStatus = 'draft' | 'published' | 'archived';

/** A number the content computes: the formula is stored, not evaluated. */
export interface ICompendiumValue {
  id: string;
  label: string;
  formula?: string;
  value?: number;
}

export interface ICompendiumFields extends IKitClassification {
  status?: TCompendiumStatus;
  /** Short text; `description`/`benefit` keep the full one. */
  summary?: string;
  costs?: IKitCost[];
  trigger?: string;
  duration?: string;
  range?: string;
  limits?: IKitLimit[];
  limitNote?: string;
  concentration?: boolean;
  values?: ICompendiumValue[];
}

/** Classes (by slug) allowed to take it; `archetypeId` narrows to one. */
export interface ICompendiumAccess {
  classSlug: string;
  archetypeId?: string;
}

/** A structured prerequisite: a leaf, or a group that nests. */
export type TRequirementNode =
  | { all: TRequirementNode[] }
  | { any: TRequirementNode[] }
  | IKitRequirement
  | { kind: 'talent'; slug: string }
  | { kind: 'attribute'; attribute: AttributeKey; min: number }
  | { kind: 'class'; slug: string; level?: number }
  | { kind: 'skill'; name: string };
