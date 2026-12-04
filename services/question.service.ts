import { createHash } from 'node:crypto';
import type {
  IQuestion,
  IQuestionHistory,
  IQuestionSource,
  QuestionAction,
  QuestionBand,
  QuestionKind,
  QuestionStatus,
  QuestionVia,
} from '../db/questions/question';
import Question from '../db/questions/questions';
import { connectDB } from '../lib/db';
import { parseQuestionBody, parseQuestionTable } from '../lib/questionBody';
import { nextQuestionState, type IQuestionPatch } from '../lib/questionState';

export class QuestionConflictError extends Error {
  current: unknown;
  constructor(current: unknown) {
    super('Outra pessoa alterou esta dúvida.');
    this.name = 'QuestionConflictError';
    this.current = current;
  }
}

export class QuestionNotFoundError extends Error {
  constructor() {
    super('Dúvida não encontrada.');
    this.name = 'QuestionNotFoundError';
  }
}

export class QuestionStateError extends Error {
  code: 'too-long' | 'transition';
  constructor(code: 'too-long' | 'transition', message: string) {
    super(message);
    this.name = 'QuestionStateError';
    this.code = code;
  }
}

export interface IQuestionFilters {
  status?: QuestionStatus;
  sectionKey?: string;
  classSlug?: string;
  band?: QuestionBand;
  kind?: QuestionKind;
  includeArchived?: boolean;
}

type Doc = IQuestion & { _id?: unknown };

export async function listQuestions(
  filters: IQuestionFilters = {}
): Promise<Doc[]> {
  await connectDB();
  const query: Record<string, unknown> = {};
  if (!filters.includeArchived) query.archived = { $ne: true };
  if (filters.status) query.status = filters.status;
  if (filters.sectionKey) query.sectionKey = filters.sectionKey;
  if (filters.classSlug) query.classSlug = filters.classSlug;
  if (filters.band) query.band = filters.band;
  if (filters.kind) query.kind = filters.kind;
  return Question.find(query)
    .select('-history')
    .sort({ sectionOrder: 1, order: 1 })
    .lean<Doc[]>();
}

export async function getQuestion(
  key: string,
  { includeArchived = false }: { includeArchived?: boolean } = {}
): Promise<Doc | null> {
  await connectDB();
  const doc = await Question.findOne({ key }).lean<Doc | null>();
  if (!doc || (doc.archived && !includeArchived)) return null;
  return doc;
}

export interface IQuestionActor {
  username: string;
}

/**
 * Grava uma resposta e/ou um status. `expectedRev` é a revisão que quem edita
 * viu (`null`: a CLI aceita a atual). Se a dúvida mudou desde então, nada é
 * gravado e `QuestionConflictError` traz a versão atual.
 */
export async function updateQuestion(
  key: string,
  patch: IQuestionPatch,
  actor: IQuestionActor,
  expectedRev: number | null,
  via: QuestionVia,
  note?: string
): Promise<Doc> {
  await connectDB();
  const current = await getQuestion(key);
  if (!current) throw new QuestionNotFoundError();
  const rev = expectedRev ?? current.rev ?? 0;
  if ((current.rev ?? 0) !== rev) throw new QuestionConflictError(current);

  const next = nextQuestionState(
    { answer: current.answer ?? '', status: current.status },
    patch
  );
  if (!next.ok) throw new QuestionStateError(next.code, next.message);
  if (!next.answerChanged && !next.statusChanged) return current;

  const now = new Date();
  const set: Record<string, unknown> = {};
  const unset: Record<string, ''> = {};

  if (next.answerChanged) {
    set.answer = next.answer;
    if (next.answer) {
      set.answeredBy = actor.username;
      set.answeredAt = now;
    } else {
      unset.answeredBy = '';
      unset.answeredAt = '';
    }
  }
  if (next.statusChanged) {
    set.status = next.status;
    set.statusChangedBy = actor.username;
    set.statusChangedAt = now;
    if (next.status === 'answered' && !next.answerChanged) {
      set.answeredBy = actor.username;
      set.answeredAt = now;
    }
    if (next.status === 'applied') {
      set.appliedBy = actor.username;
      set.appliedAt = now;
    } else {
      unset.appliedBy = '';
      unset.appliedAt = '';
    }
  }

  const action: QuestionAction = next.answerChanged ? 'answer' : 'status';
  const entry: IQuestionHistory = { at: now, by: actor.username, via, action };
  if (next.statusChanged) {
    entry.from = current.status;
    entry.to = next.status;
  }
  if (next.answerChanged && current.answer) entry.answerBefore = current.answer;
  if (note) entry.note = note.slice(0, 200);

  const update: Record<string, unknown> = {
    $set: set,
    $inc: { rev: 1 },
    $push: { history: { $each: [entry], $slice: -50 } },
  };
  if (Object.keys(unset).length) update.$unset = unset;

  const saved = await Question.findOneAndUpdate(
    { key, rev: current.rev ?? 0 },
    update,
    { returnDocument: 'after' }
  ).lean<Doc | null>();
  if (!saved) {
    throw new QuestionConflictError(await getQuestion(key));
  }
  return saved;
}

/** Marca (ou, com `undo`, desmarca) como aplicada; só vale para respondidas. */
export async function markQuestionApplied(
  key: string,
  options: { actor: IQuestionActor; note?: string; undo?: boolean }
): Promise<Doc> {
  const current = await getQuestion(key);
  if (!current) throw new QuestionNotFoundError();
  if (options.undo) {
    if (current.status !== 'applied') {
      throw new QuestionStateError(
        'transition',
        'A dúvida não está marcada como aplicada.'
      );
    }
    return updateQuestion(
      key,
      { status: 'answered' },
      options.actor,
      null,
      'cli',
      options.note
    );
  }
  if (current.status !== 'answered') {
    throw new QuestionStateError(
      'transition',
      'Só uma dúvida respondida pode ser marcada como aplicada.'
    );
  }
  return updateQuestion(
    key,
    { status: 'applied' },
    options.actor,
    null,
    'cli',
    options.note
  );
}

// ---------------------------------------------------------------------------
// Importação da fonte (idempotente; nunca toca resposta nem status)
// ---------------------------------------------------------------------------

export interface IUpsertReport {
  added: string[];
  changed: { key: string; hadAnswer: boolean }[];
  unchanged: number;
  missing: string[];
  archived: string[];
}

const sha1 = (value: unknown) =>
  createHash('sha1').update(JSON.stringify(value)).digest('hex');

type Content = Omit<
  IQuestion,
  | 'contentHash'
  | 'archived'
  | 'answer'
  | 'status'
  | 'rev'
  | 'history'
  | 'answeredBy'
  | 'answeredAt'
  | 'appliedBy'
  | 'appliedAt'
  | 'statusChangedBy'
  | 'statusChangedAt'
>;

export function buildQuestionContents(
  data: IQuestionSource
): (Content & { contentHash: string })[] {
  const sections = new Map(data.sections.map((s) => [s.key, s]));
  const seen = new Set<string>();
  return data.questions.map((q) => {
    if (seen.has(q.key)) throw new Error(`Chave repetida: ${q.key}`);
    seen.add(q.key);
    const section = sections.get(q.sectionKey);
    if (!section) {
      throw new Error(`Seção desconhecida em ${q.key}: ${q.sectionKey}`);
    }
    let body;
    let table;
    try {
      body = parseQuestionBody(q.bodyHtml);
      table = q.table ? parseQuestionTable(q.table) : undefined;
    } catch (error) {
      throw new Error(`${q.key}: ${(error as Error).message}`);
    }
    const content: Content = {
      key: q.key,
      sectionKey: section.key,
      sectionTitle: section.title,
      sectionGroup: section.group,
      sectionOrder: section.order,
      classSlug: section.classSlug ?? null,
      kind: q.kind,
      band: q.band,
      alsoAbove10: !!q.alsoAbove10,
      title: q.title,
      body,
      order: q.order,
      ...(section.subtitle ? { sectionSubtitle: section.subtitle } : {}),
      ...(table ? { table } : {}),
    };
    return { ...content, contentHash: sha1(content) };
  });
}

export async function upsertQuestionsFromSource(
  data: IQuestionSource,
  { apply, archiveMissing }: { apply: boolean; archiveMissing?: boolean }
): Promise<IUpsertReport> {
  const contents = buildQuestionContents(data);
  await connectDB();
  const existing = await Question.find({})
    .select('key contentHash archived answer')
    .lean<Pick<IQuestion, 'key' | 'contentHash' | 'archived' | 'answer'>[]>();
  const byKey = new Map(existing.map((d) => [d.key, d]));
  const report: IUpsertReport = {
    added: [],
    changed: [],
    unchanged: 0,
    missing: [],
    archived: [],
  };
  const now = new Date();

  for (const content of contents) {
    const found = byKey.get(content.key);
    if (!found) {
      report.added.push(content.key);
      if (apply) {
        await Question.create({
          ...content,
          archived: false,
          answer: '',
          status: 'open',
          rev: 0,
          history: [],
        });
      }
      continue;
    }
    if (found.contentHash === content.contentHash && !found.archived) {
      report.unchanged += 1;
      continue;
    }
    report.changed.push({ key: content.key, hadAnswer: !!found.answer });
    if (apply) {
      const { key, ...fields } = content;
      await Question.updateOne(
        { key },
        {
          $set: { ...fields, archived: false },
          $inc: { rev: 1 },
          $push: {
            history: {
              $each: [
                {
                  at: now,
                  by: 'seed',
                  via: 'seed',
                  action: 'content',
                } satisfies IQuestionHistory,
              ],
              $slice: -50,
            },
          },
        }
      );
    }
  }

  const sourceKeys = new Set(contents.map((c) => c.key));
  for (const doc of existing) {
    if (sourceKeys.has(doc.key)) continue;
    report.missing.push(doc.key);
    if (archiveMissing && !doc.archived) {
      report.archived.push(doc.key);
      if (apply) {
        await Question.updateOne(
          { key: doc.key },
          { $set: { archived: true }, $inc: { rev: 1 } }
        );
      }
    }
  }
  return report;
}
