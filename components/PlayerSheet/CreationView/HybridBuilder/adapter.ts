import type { ICitizenRaceChoice } from '@/db/citizens/citizen.d';
import type { TClientHybridRow } from '@/lib/hybrid/client';
import type { IHybridRace } from '@/lib/hybrid/rules';
import type { ISpeedSpec } from '@/lib/raceRules';

export interface IHybridRows {
  rows: TClientHybridRow[];
  classified: string[];
}

export interface IHybridChange {
  choice?: ICitizenRaceChoice;
  racialPicks?: string[];
}

/**
 * Everything the builder needs from whoever hosts it: the creation draft or,
 * later, a sheet already sent.
 */
export interface IHybridBuilderAdapter {
  /** The mixed race itself. */
  mixed: Pick<IHybridRace, 'managed' | 'choiceRules' | 'creationGrants'>;
  choice: ICitizenRaceChoice;
  racialPicks: string[];
  staffSpeed?: ISpeedSpec;
  /** False while the host cannot take changes. */
  canEdit: boolean;
  isStaff: boolean;
  /**
   * Review of a sheet already sent: attributes are not picked there and
   * nothing is recalculated.
   */
  inSheet?: boolean;
  /**
   * Matrix rows of these origins; rejects when they cannot be read. Must keep
   * its identity between renders, or the builder asks again on each one.
   */
  fetchRows: (origins: string[], granted: string[]) => Promise<IHybridRows>;
  /** Staff only. `null` goes back to the calculated speed. */
  saveSpeed: (speed: ISpeedSpec | null) => void;
  /** Only the keys present are written. */
  save: (change: IHybridChange) => void;
  /**
   * Marks an origin still loading as the newest race pick. The returned
   * function is false once another pick has been made since.
   */
  claimRacePick: () => () => boolean;
  /** The race codex: to swap the race, or to read one of them. */
  openCodex: (read?: { slug: string; name: string }) => void;
}
