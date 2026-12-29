import type { ISummon } from '../../db/summons/summon';

export interface ISummonDocWarning {
  /** Heading of the document the warning is about. */
  section: string;
  message: string;
  /** The original text that was not read. */
  text?: string;
}

export interface ISummonDocResult {
  summon: ISummon;
  warnings: ISummonDocWarning[];
}

export const SUMMON_DOC_LIMITS = {
  /** Whole file, in bytes (UTF-8). */
  bytes: 512 * 1024,
  /** A table line longer than four of these is not read. */
  cell: 2000,
} as const;
