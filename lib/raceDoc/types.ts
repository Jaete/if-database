import type { IRaceData } from '../../db/races/race.d';
import type { IRaceChoices } from './choices';

export interface IRaceDocIssue {
  level: 'error' | 'warning';
  /** Where it happened: the block name ("Meridianos"), a section or "Documento". */
  where: string;
  line?: number;
  message: string;
}

/** Image already uploaded for a document image id (CLI only). */
export interface IArtEntry {
  url: string;
  imageId: string;
}

export interface IRaceDocOptions {
  /** Counts the document must bring; without it they come from the info table. */
  expected?: { subraces: number; evolutions: number };
  /** Name (folded) → slug that an existing sheet already points to. */
  preservedSlugs?: Record<string, string>;
  /** Creation choices from a data table; wins over the document section. */
  choices?: IRaceChoices;
  art?: Record<string, IArtEntry>;
  /** Trait names whose rules are deferred in prose (no "Estado" pair). */
  pendingByName?: ReadonlySet<string>;
  /** Fadas: the base race keeps no trait for sheets without a sub-race. */
  baseOnlyEmpty?: boolean;
}

export type TRaceDocData = Omit<IRaceData, 'warnings'>;

export interface IRaceDocImage {
  where: string;
  id: string;
  url: string;
  focus: string;
  via: 'upload' | 'fallback';
}

export interface IRaceDocResult {
  /** `null` when the document has no main race block. */
  data: TRaceDocData | null;
  /** At most `MAX_ISSUES` (errors first); see `totals` for the real count. */
  issues: IRaceDocIssue[];
  /** Real counts before the list was cut. */
  totals: { errors: number; warnings: number };
  images: IRaceDocImage[];
}

/** Report function handed to the block parsers. */
export type TWarn = (message: string, line?: number) => void;

export type TReport = (
  level: 'error' | 'warning',
  where: string,
  message: string,
  line?: number
) => void;
