import type {
  IClassKit,
  IKitLimit,
  IKitRequirement,
} from '../../db/classDrafts/classKit.d';
import type {
  IDraftPending,
  IDraftReview,
} from '../../db/classDrafts/classDraft.d';

export interface IClassDocIssue {
  level: 'error' | 'warning';
  where: string;
  line?: number;
  message: string;
}

/**
 * What the document only says in prose. Every entry quotes the excerpt it comes
 * from; a quote that is not in the document fails the import.
 */
export interface IClassOverlay {
  /** File name of the document this overlay completes. */
  document?: string;
  slug?: string;
  expected?: Record<string, number>;
  archetypeLevel?: { level: number; quote: string };
  stanceSwitch?: { type: string; quote: string };
  requirements?: {
    /** "archetype:<id>" or a power ref ("P101"). */
    target: string;
    requirement: IKitRequirement;
    quote: string;
  }[];
  powers?: {
    ref: string;
    limits?: IKitLimit[];
    /** Refs of the powers this one changes. */
    improves?: string[];
    quote: string;
  }[];
  choiceSets?: {
    id: string;
    name: string;
    archetypeId?: string;
    powerRef?: string;
    picks?: { level: number; count: number }[];
    picksFormula?: string;
    options?: string[];
    optionsFromTable?: { ref: string; column: number };
    freeText?: boolean;
    pending?: string[];
    quote: string;
  }[];
  resources?: {
    id: string;
    name: string;
    archetypeId?: string;
    min?: number;
    max?: number;
    minFormula?: string;
    maxFormula?: string;
    pending?: string[];
    quote: string;
  }[];
  pendings?: { target: string; text: string; quote: string }[];
}

export interface IClassDocResult {
  kit: IClassKit | null;
  pendings: IDraftPending[];
  review: IDraftReview[];
  issues: IClassDocIssue[];
  /** Lines left out on purpose, with the reason. */
  ignored: { line: number; reason: string; text: string }[];
  counts: Record<string, number>;
}
