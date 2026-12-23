/**
 * What the owner and the staff see of a point-based mixed sheet and the public
 * read does not. Pure; the caller has already checked who is asking.
 */

import type { ICitizenRaceTraitRef } from '../../db/citizens/citizen.d';
import type { IHybridRow } from '../../db/hybridMatrix/hybridRow.d';
import type { ISpeedSpec } from '../raceRules';
import { toClientRow, type TClientHybridRow } from './client';
import type { IHybridIssue, IHybridResult, THybridVia } from './rules';
import { hybridSpeedIssue } from './sheet';

export interface ISheetHeritage {
  points: number;
  spent: number;
  /** Blocks, missing steps, warnings and narrator review items. */
  issues: IHybridIssue[];
  traits: {
    ref: ICitizenRaceTraitRef;
    origin?: string;
    via: THybridVia;
    effective: boolean;
    pendingAnatomy: boolean;
  }[];
  // ── Staff of the sheet only ──
  rows?: TClientHybridRow[];
  /** The races that can be an origin. */
  classified?: string[];
  staffSpeed?: ISpeedSpec | null;
}

export interface IStaffHeritage {
  rows: IHybridRow[];
  classified: string[];
  staffSpeed?: ISpeedSpec | null;
}

/** `staff` is null for the owner, who gets no matrix rows. */
export function heritageView(
  result: IHybridResult,
  rows: IHybridRow[],
  staffSpeed: ISpeedSpec | null | undefined,
  staff: Omit<IStaffHeritage, 'staffSpeed'> | null
): ISheetHeritage {
  const speedIssue = hybridSpeedIssue(result, rows, staffSpeed);
  return {
    points: result.points,
    spent: result.spent,
    issues: speedIssue ? [...result.issues, speedIssue] : result.issues,
    traits: result.traits.map((t) => ({
      ref: t.ref,
      ...(t.origin ? { origin: t.origin } : {}),
      via: t.via,
      effective: t.effective,
      pendingAnatomy: t.pendingAnatomy,
    })),
    ...(staff
      ? {
          rows: staff.rows.map(toClientRow),
          classified: staff.classified,
          staffSpeed: staffSpeed ?? null,
        }
      : {}),
  };
}
