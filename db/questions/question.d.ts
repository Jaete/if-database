import type { IQuestionTable, QuestionBlock } from '../../lib/questionBody';

export type QuestionKind = 'decide' | 'missingText' | 'verify';
export type QuestionBand = 'upTo10' | 'above10' | 'noLevel';
export type QuestionStatus = 'open' | 'answered' | 'applied';
export type QuestionVia = 'web' | 'cli' | 'seed';
export type QuestionAction = 'answer' | 'status' | 'content';
export type QuestionGroup = 'project' | 'narrator';

export interface IQuestionHistory {
  at: Date;
  by: string;
  via: QuestionVia;
  action: QuestionAction;
  from?: string;
  to?: string;
  /** A resposta que existia antes de ser trocada. */
  answerBefore?: string;
  note?: string;
}

export interface IQuestion {
  key: string;
  sectionKey: string;
  sectionTitle: string;
  sectionGroup: QuestionGroup;
  sectionSubtitle?: string;
  sectionOrder: number;
  classSlug?: string | null;
  kind: QuestionKind;
  band: QuestionBand;
  alsoAbove10: boolean;
  title: string;
  body: QuestionBlock[];
  table?: IQuestionTable;
  order: number;
  contentHash: string;
  archived: boolean;
  answer: string;
  status: QuestionStatus;
  answeredBy?: string;
  answeredAt?: Date;
  appliedBy?: string;
  appliedAt?: Date;
  statusChangedBy?: string;
  statusChangedAt?: Date;
  /** Contador para concorrência otimista. */
  rev: number;
  history?: IQuestionHistory[];
}

/** Uma seção na fonte (JSON canônico). */
export interface IQuestionSourceSection {
  key: string;
  title: string;
  group: QuestionGroup;
  subtitle?: string;
  classSlug: string | null;
  order: number;
}

/** Uma dúvida na fonte (JSON canônico). */
export interface IQuestionSourceItem {
  key: string;
  sectionKey: string;
  kind: QuestionKind;
  band: QuestionBand;
  alsoAbove10: boolean;
  title: string;
  bodyHtml: string;
  table?: IQuestionTable;
  order: number;
}

export interface IQuestionSource {
  sections: IQuestionSourceSection[];
  questions: IQuestionSourceItem[];
}
