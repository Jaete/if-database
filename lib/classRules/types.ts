/**
 * Sheet-side state of a class 2.0 and the answers of the rules engine. The class
 * itself is the kit (`db/classes/classKit.d.ts`). Nothing here touches the
 * database or React.
 */

import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';

export interface ISheetRace {
  /** Race slug of the sheet. */
  race?: string;
  /** `raceChoice` of the sheet: sub-race and, for a mixed one, its origins. */
  choice?: ICitizenRaceChoice;
  /** Size category the race states, literal (see `raceSizeOf`). */
  size?: string;
  /** The race has no usable Chi (see `raceLacksChi`). */
  noChi?: boolean;
}

export interface ISheetTechnique {
  /** Level of the class table slot this pick fills. */
  slotLevel: number;
  powerId: string;
  /** Internal option of the technique (option id, or the free text). */
  option?: string;
  /**
   * Level the technique counts as learned at, for what depends on it: the slot
   * level, or an earlier one when retraining moved it to a later slot.
   */
  acquiredAtLevel: number;
}

/** An internal choice due by level (element, school, patron...). */
export interface ISheetChoice {
  setId: string;
  optionId: string;
}

export interface IClassSheet {
  level: number;
  race: ISheetRace;
  archetype?: { id: string; chosenAtLevel: number };
  techniques: ISheetTechnique[];
  choices: ISheetChoice[];
  /**
   * The one-time retraining window of the archetype choice is gone, whether it
   * was used or declined.
   */
  retrainClosed?: boolean;
}

export interface IEligibility {
  eligible: boolean;
  /** Why it is locked, in pt-BR; empty when eligible. */
  reasons: string[];
  /** Informative requirements: shown, never locking. */
  notes: string[];
}

export interface IOptionState {
  id: string;
  name: string;
  locked: boolean;
  reason?: string;
  /** Something the engine cannot check: shown, never locking. */
  note?: string;
  /** Locked until this set holds the option; a draft of that set unlocks it. */
  unlockedBy?: string;
  /** Parent options that offer it (sets with `within`). */
  of?: string[];
  /** Not offered by the parent held: only the staff is shown it. */
  outside?: boolean;
}

export interface ISheetPending {
  kind: 'technique' | 'choice' | 'archetype';
  /** A blocking pending keeps the level from being closed. */
  blocking: boolean;
  message: string;
  slotLevel?: number;
  setId?: string;
  missing?: number;
}

export type TRulesResult =
  | { ok: true; sheet: IClassSheet }
  | { ok: false; errors: string[] };
