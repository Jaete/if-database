import type { ISummon } from '../../db/summons/summon';

export interface ISummonDocWarning {
  /** Heading of the document the warning is about. */
  section: string;
  message: string;
  /** The original text that was not read. */
  text?: string;
}

/**
 * What the sheet says that the stored shape cannot hold: names still to be
 * looked up, and which values are our defaults rather than written ones.
 */
export interface ISummonDocRefs {
  /** Bestiary creature named by a form, by form id. */
  bestiary: Record<string, { name: string; useSheet?: boolean }>;
  /** Mutations hidden only because the sheet does not say. */
  unstatedHidden: string[];
  /** Branches whose origin was assumed. */
  unstatedParent: string[];
  /** Linked forms whose "use the sheet" was assumed. */
  unstatedSheet: string[];
  /** Abilities whose actor was assumed. */
  defaultedActor: string[];
}

export interface ISummonDocResult {
  summon: ISummon;
  warnings: ISummonDocWarning[];
  /** Animal sheets only. */
  refs?: ISummonDocRefs;
}

export const SUMMON_DOC_LIMITS = {
  /** Whole file, in bytes (UTF-8). */
  bytes: 512 * 1024,
  /** A table line longer than four of these is not read. */
  cell: 2000,
} as const;
