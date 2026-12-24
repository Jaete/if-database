import { Document } from 'mongoose';
import type { IClassKit } from './classKit.d';

export interface IDraftPending {
  /** "nivel:1", "P95", "archetype:defensor", "classe"... */
  target: string;
  text: string;
}

export interface IDraftReview {
  target: string;
  /** Editorial remark found inside a public text; never cut automatically. */
  excerpt: string;
}

export interface IDraftHistoryEntry {
  version: number;
  at: Date;
  docVersion?: string;
  sourceHash: string;
  overlayHash: string;
  /** Targets whose content changed since the previous version. */
  changed: string[];
}

export interface IClassDraftData {
  slug: string;
  name: string;
  version: number;
  sourceHash: string;
  overlayHash: string;
  kit: IClassKit;
  pendings: IDraftPending[];
  review: IDraftReview[];
  history: IDraftHistoryEntry[];
}

export default interface IClassDraft extends IClassDraftData, Document {
  createdAt?: Date;
  updatedAt?: Date;
}
