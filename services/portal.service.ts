import type {
  IPortalContent,
  IPortalDoc,
  IPortalEditor,
  IPortalRevision,
  PortalRevisionAction,
} from '../db/portal/portal';
import Portal from '../db/portal/portals';
import PortalRevision from '../db/portalRevisions/portalRevisions';
import User from '../db/users/users';
import { connectDB } from '../lib/db';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { PORTAL_REVISIONS_KEEP } from '../lib/portalLimits';
import { upgradePortalContent } from '../lib/portalMigrate';
import {
  sanitizePortalContent,
  validatePortalContent,
  type IPortalError,
} from '../lib/portalValidate';

export const PORTAL_KEY = 'main';

// Restores have their own cap, so they never push publish entries out.
export const PORTAL_RESTORES_KEEP = 10;

export class PortalConflictError<T = IPortalContent> extends Error {
  current: IPortalState<T>;
  constructor(current: IPortalState<T>) {
    super('Outra pessoa alterou o portal.');
    this.name = 'PortalConflictError';
    this.current = current;
  }
}

export class PortalValidationError extends Error {
  errors: IPortalError[];
  constructor(errors: IPortalError[]) {
    super('Conteúdo inválido.');
    this.name = 'PortalValidationError';
    this.errors = errors;
  }
}

export class PortalNotFoundError extends Error {
  constructor(message = 'Não encontrado.') {
    super(message);
    this.name = 'PortalNotFoundError';
  }
}

export class PortalEditorError extends Error {
  code: 'missing-user' | 'duplicate';
  constructor(code: 'missing-user' | 'duplicate', message: string) {
    super(message);
    this.name = 'PortalEditorError';
    this.code = code;
  }
}

export interface IPortalActor {
  username: string;
}

// What the editor receives: both versions plus the metadata of each.
export interface IPortalState<T = IPortalContent> {
  key: string;
  rev: number;
  draft: T;
  published: T;
  draftUpdatedBy?: string;
  draftUpdatedAt?: string;
  publishedBy?: string;
  publishedAt?: string;
  publishedRev: number;
}

export interface IPortalRevisionMeta {
  id: string;
  at: string;
  by: string;
  action: PortalRevisionAction;
  rev: number;
}

type Doc = IPortalDoc & { _id?: unknown };

// What changes between the documents that share this draft/publish flow.
export interface IPortalKind<T> {
  defaults: T;
  /** Shapes a stored version into the current model. */
  upgrade: (content: unknown) => T;
  validate: (
    content: unknown
  ) => { ok: true; content: T } | { ok: false; errors: IPortalError[] };
}

const PORTAL_KIND: IPortalKind<IPortalContent> = {
  defaults: PORTAL_CONTENT,
  // Stored v1 documents are upgraded in shape only (no validation).
  upgrade: (content) => upgradePortalContent(content) as IPortalContent,
  validate: validatePortalContent,
};

// The default of every `kind` parameter: T is IPortalContent when omitted.
const portalKind = <T>() => PORTAL_KIND as unknown as IPortalKind<T>;

const iso = (value?: Date) =>
  value ? new Date(value).toISOString() : undefined;

function toState<T>(
  doc: Doc | null,
  key: string,
  kind: IPortalKind<T>
): IPortalState<T> {
  if (!doc) {
    return {
      key,
      rev: 0,
      draft: kind.defaults,
      published: kind.defaults,
      publishedRev: 0,
    };
  }
  return {
    key: doc.key,
    rev: doc.rev,
    draft: kind.upgrade(doc.draft),
    published: kind.upgrade(doc.published),
    draftUpdatedBy: doc.draftUpdatedBy,
    draftUpdatedAt: iso(doc.draftUpdatedAt),
    publishedBy: doc.publishedBy,
    publishedAt: iso(doc.publishedAt),
    publishedRev: doc.publishedRev ?? 0,
  };
}

const isDuplicateKey = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: number }).code === 11000;

async function conflict<T>(key: string, kind: IPortalKind<T>): Promise<never> {
  throw new PortalConflictError(
    toState(await Portal.findOne({ key }).lean<Doc | null>(), key, kind)
  );
}

/**
 * The published content, tolerant: an invalid href/image is repaired. A missing
 * document serves the built-in content. A database error THROWS: the caller
 * that caches must not cache a fallback.
 */
export async function loadPublishedPortal(
  key = PORTAL_KEY
): Promise<IPortalContent> {
  await connectDB();
  // Projection: the draft never leaves the database on the public path.
  const doc = await Portal.findOne({ key })
    .select('published')
    .lean<{ published?: unknown } | null>();
  if (!doc?.published) return PORTAL_CONTENT;
  return sanitizePortalContent(doc.published);
}

/** Same as loadPublishedPortal, but any error falls back to the built-in content. */
export async function getPublishedPortal(
  key = PORTAL_KEY
): Promise<IPortalContent> {
  try {
    return await loadPublishedPortal(key);
  } catch (error) {
    console.error('Falha ao ler o portal publicado', error);
    return PORTAL_CONTENT;
  }
}

export async function getPortalForEditor<T = IPortalContent>(
  key = PORTAL_KEY,
  kind: IPortalKind<T> = portalKind<T>()
): Promise<IPortalState<T>> {
  await connectDB();
  return toState(await Portal.findOne({ key }).lean<Doc | null>(), key, kind);
}

/** The draft for the preview page, tolerant like the public read. */
export async function getDraftPortal(
  key = PORTAL_KEY
): Promise<IPortalContent> {
  await connectDB();
  const doc = await Portal.findOne({ key })
    .select('draft')
    .lean<{ draft?: unknown } | null>();
  return doc?.draft ? sanitizePortalContent(doc.draft) : PORTAL_CONTENT;
}

function strict<T>(content: unknown, kind: IPortalKind<T>): T {
  const result = kind.validate(content);
  if (!result.ok) throw new PortalValidationError(result.errors);
  return result.content;
}

const portalIndexes = globalThis as typeof globalThis & {
  __ifdbPortalIndexes?: Promise<void>;
};

/**
 * The unique index on `key` is what keeps a single 'main' document. Mongoose
 * builds it asynchronously, so every upsert waits for it here. Memoized on
 * globalThis; a failure clears the memo so the next call retries.
 */
export function ensurePortalIndexes(): Promise<void> {
  if (!portalIndexes.__ifdbPortalIndexes) {
    portalIndexes.__ifdbPortalIndexes = (async () => {
      await connectDB();
      await Portal.createIndexes();
    })().catch((error: unknown) => {
      portalIndexes.__ifdbPortalIndexes = undefined;
      throw error;
    });
  }
  return portalIndexes.__ifdbPortalIndexes;
}

/** Creates the document (draft = published = built-in) when absent. */
async function ensurePortal(key: string) {
  await ensurePortalIndexes();
  try {
    await Portal.updateOne(
      { key },
      {
        $setOnInsert: {
          draft: PORTAL_CONTENT,
          published: PORTAL_CONTENT,
          rev: 0,
          publishedRev: 0,
          publishedBy: 'seed',
          publishedAt: new Date(),
          editors: [],
        },
      },
      { upsert: true }
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
}

/**
 * Writes the draft. `expectedRev` is the revision the editor last saw: the
 * filter matches only that revision, so two simultaneous saves cannot both
 * win. Rev 0 with no document yet creates it (published = built-in).
 */
export async function saveDraft<T = IPortalContent>(
  key: string,
  content: unknown,
  expectedRev: number,
  actor: IPortalActor,
  kind: IPortalKind<T> = portalKind<T>()
): Promise<IPortalState<T>> {
  const valid = strict(content, kind);
  await connectDB();
  if (expectedRev === 0) await ensurePortalIndexes();
  const now = new Date();
  try {
    const doc = await Portal.findOneAndUpdate(
      { key, rev: expectedRev },
      {
        $set: {
          draft: valid,
          draftUpdatedBy: actor.username,
          draftUpdatedAt: now,
        },
        $inc: { rev: 1 },
        ...(expectedRev === 0 && {
          $setOnInsert: {
            published: kind.defaults,
            publishedRev: 0,
            publishedBy: 'seed',
            publishedAt: now,
            editors: [],
          },
        }),
      },
      { upsert: expectedRev === 0, returnDocument: 'after' }
    ).lean<Doc | null>();
    if (!doc) return conflict(key, kind);
    return toState(doc, key, kind);
  } catch (error) {
    if (isDuplicateKey(error)) return conflict(key, kind);
    throw error;
  }
}

/** Keeps the newest `keep` entries of one action; older ones are removed. */
async function pruneRevisions(
  key: string,
  action: PortalRevisionAction,
  keep: number
) {
  const stale = await PortalRevision.find({ portalKey: key, action })
    .sort({ at: -1, _id: -1 })
    .skip(keep)
    .select('_id')
    .lean<{ _id: unknown }[]>();
  if (stale.length > 0) {
    await PortalRevision.deleteMany({
      _id: { $in: stale.map((s) => s._id) },
    });
  }
}

async function recordRevision(
  key: string,
  action: PortalRevisionAction,
  by: string,
  content: IPortalContent,
  rev: number
) {
  try {
    await PortalRevision.create({
      portalKey: key,
      at: new Date(),
      by,
      action,
      content,
      rev,
    });
    await pruneRevisions(key, 'publish', PORTAL_REVISIONS_KEEP);
    await pruneRevisions(key, 'restore', PORTAL_RESTORES_KEEP);
  } catch (error) {
    // The content is already saved; losing the history entry must not undo it.
    console.error('Falha ao registrar a revisão do portal', error);
  }
}

/** Takes the draft live (atomic on `rev`) and records the revision. */
export async function publishDraft<T = IPortalContent>(
  key: string,
  expectedRev: number,
  actor: IPortalActor,
  kind: IPortalKind<T> = portalKind<T>()
): Promise<IPortalState<T>> {
  await connectDB();
  const current = await Portal.findOne({ key, rev: expectedRev })
    .select('draft')
    .lean<{ draft: unknown } | null>();
  if (!current) {
    const exists = await Portal.exists({ key });
    if (!exists && expectedRev === 0) {
      throw new PortalNotFoundError('Não há rascunho para publicar.');
    }
    return conflict(key, kind);
  }
  // The draft was validated on save, but publish is the moment it becomes
  // public: a stored v1 draft is upgraded and validated here, and what goes
  // live is the validated copy.
  const validated = strict(kind.upgrade(current.draft), kind);

  const doc = await Portal.findOneAndUpdate(
    { key, rev: expectedRev },
    [
      {
        $set: {
          // $literal: the content must not be read as aggregation expressions.
          published: { $literal: validated },
          publishedBy: actor.username,
          publishedAt: '$$NOW',
          rev: { $add: ['$rev', 1] },
          publishedRev: { $add: ['$rev', 1] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  ).lean<Doc | null>();
  if (!doc) return conflict(key, kind);
  await recordRevision(key, 'publish', actor.username, doc.published, doc.rev);
  return toState(doc, key, kind);
}

/** Throws away the draft: it becomes the published content again. */
export async function discardDraft<T = IPortalContent>(
  key: string,
  expectedRev: number,
  actor: IPortalActor,
  kind: IPortalKind<T> = portalKind<T>()
): Promise<IPortalState<T>> {
  await connectDB();
  const doc = await Portal.findOneAndUpdate(
    { key, rev: expectedRev },
    [
      {
        $set: {
          draft: '$published',
          draftUpdatedBy: actor.username,
          draftUpdatedAt: '$$NOW',
          rev: { $add: ['$rev', 1] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  ).lean<Doc | null>();
  if (!doc) {
    if (!(await Portal.exists({ key })) && expectedRev === 0) {
      return toState(null, key, kind);
    }
    return conflict(key, kind);
  }
  return toState(doc, key, kind);
}

export async function listRevisions(
  key = PORTAL_KEY
): Promise<IPortalRevisionMeta[]> {
  await connectDB();
  const docs = await PortalRevision.find({ portalKey: key })
    .select('-content')
    .sort({ at: -1, _id: -1 })
    .limit(PORTAL_REVISIONS_KEEP + PORTAL_RESTORES_KEEP)
    .lean<(Omit<IPortalRevision, 'content'> & { _id: unknown })[]>();
  return docs.map((d) => ({
    id: String(d._id),
    at: new Date(d.at).toISOString(),
    by: d.by,
    action: d.action,
    rev: d.rev,
  }));
}

/** Copies an old revision into the draft (nothing goes live). */
export async function restoreRevision(
  key: string,
  revisionId: string,
  expectedRev: number,
  actor: IPortalActor
): Promise<IPortalState> {
  await connectDB();
  let revision: { content: unknown } | null = null;
  try {
    revision = await PortalRevision.findOne({ _id: revisionId, portalKey: key })
      .select('content')
      .lean<{ content: unknown } | null>();
  } catch {
    // malformed id
  }
  if (!revision) throw new PortalNotFoundError('Revisão não encontrada.');
  const state = await saveDraft(
    key,
    upgradePortalContent(revision.content),
    expectedRev,
    actor
  );
  await recordRevision(key, 'restore', actor.username, state.draft, state.rev);
  return state;
}

export async function listEditors(key = PORTAL_KEY): Promise<IPortalEditor[]> {
  await connectDB();
  const doc = await Portal.findOne({ key })
    .select('editors')
    .lean<{ editors?: IPortalEditor[] } | null>();
  return doc?.editors ?? [];
}

export async function isPortalEditorName(
  username: string,
  key = PORTAL_KEY
): Promise<boolean> {
  await connectDB();
  return !!(await Portal.exists({ key, 'editors.username': username }));
}

export async function addEditor(
  key: string,
  username: string,
  actor: IPortalActor
): Promise<IPortalEditor[]> {
  await connectDB();
  if (!(await User.exists({ username }))) {
    throw new PortalEditorError(
      'missing-user',
      'Esse usuário não existe no app.'
    );
  }
  await ensurePortal(key);
  const result = await Portal.updateOne(
    { key, 'editors.username': { $ne: username } },
    {
      $push: {
        editors: { username, addedBy: actor.username, addedAt: new Date() },
      },
    }
  );
  if (result.modifiedCount === 0) {
    throw new PortalEditorError('duplicate', 'Essa pessoa já é editora.');
  }
  return listEditors(key);
}

export async function removeEditor(
  key: string,
  username: string
): Promise<IPortalEditor[]> {
  await connectDB();
  await Portal.updateOne({ key }, { $pull: { editors: { username } } });
  return listEditors(key);
}
