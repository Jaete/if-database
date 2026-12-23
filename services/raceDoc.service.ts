// No 'use server' on purpose: these functions write to the database without
// checking the role. The role check lives in the routes
// (`app/api/races/import/doc` and `app/api/races/[slug]/art`).

import RaceModel from '../db/races/races';
import ImageModel from '../db/images/images';
import PlayerModel from '../db/players/players';
import {
  safeFetchImage,
  SafeFetchError,
  type ISafeFetchOptions,
} from '../lib/safeFetch';
import type IRace from '../db/races/race.d';
import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import {
  buildRaceDoc,
  buildReview,
  diffRaces,
  findAffected,
  isConvertibleUrl,
  isReservedRaceSlug,
  isStoredArt,
  parseArtWhere,
  reservedSlugMessage,
  removedItems,
  removedTraits,
  type IAffectedSheet,
  type IRaceDiff,
  type IRaceReview,
  type IRaceDocImage,
  type IRaceDocIssue,
  type IRemovedItem,
  type IRemovedTrait,
  type ISheetRef,
  type TRaceDocData,
  type TRaceShape,
} from '../lib/raceDoc';
import {
  createImage,
  deleteUnreferencedImages,
  ImageUploadError,
  MAX_INPUT_BYTES,
  uploadedImageIds,
} from './image.service';
import { keepSubraceCrests } from '../lib/raceCrest';
import { getHybridRows } from './hybridMatrix.service';
import { matrixImportWarnings } from '../lib/hybrid/matrix';
import { hybridPointsOf } from '../lib/hybrid/rules';

/** Failure with the HTTP status the route should answer. */
export class RaceDocError extends Error {
  constructor(
    message: string,
    public status: number,
    public reason: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export interface IRaceConflict {
  name: string;
  managed: boolean;
  /** ISO string; the client sends it back as `expectedUpdatedAt`. */
  updatedAt: string;
  diff: IRaceDiff;
  removedSubraces: IRemovedItem[];
  removedEvolutions: IRemovedItem[];
  removedLineages: IRemovedItem[];
  /** Traits that disappear (renamed or dropped). */
  renamedTraits: IRemovedTrait[];
  affected: IAffectedSheet[];
  /** Current × document, item by item, for the review panel. */
  review: IRaceReview;
}

export interface IRaceDocPreview {
  data: TRaceDocData | null;
  issues: IRaceDocIssue[];
  images: IRaceDocImage[];
  conflict: IRaceConflict | null;
}

type TStored = Omit<IRace, keyof import('mongoose').Document> & {
  _id: unknown;
};

const SCHEMA = 'Esquema';

async function interpret(text: string) {
  const result = buildRaceDoc(text);
  const issues = [...result.issues];
  if (result.data) {
    try {
      await new RaceModel({ ...result.data, managed: true }).validate();
    } catch (error) {
      const errors = (error as { errors?: Record<string, { message: string }> })
        .errors;
      if (!errors) throw error;
      for (const [path, e] of Object.entries(errors)) {
        issues.push({
          level: 'error',
          where: SCHEMA,
          message: `${path}: ${e.message}`,
        });
      }
    }
    if (isReservedRaceSlug(result.data.slug)) {
      issues.push({
        level: 'error',
        where: SCHEMA,
        message: reservedSlugMessage(result.data.slug),
      });
    }
    for (const image of result.images) {
      if (!isStoredArt(image.url) && !isConvertibleUrl(image.url)) {
        issues.push({
          level: 'warning',
          where: image.where,
          message: `A imagem (${image.url}) não é um endereço https público; ela fica como link externo e não será convertida.`,
        });
      }
    }
  }
  return { data: result.data, issues, images: result.images };
}

const hasErrors = (issues: IRaceDocIssue[]) =>
  issues.some((i) => i.level === 'error');

async function affectedSheets(
  race: TStored,
  next: TRaceShape
): Promise<IAffectedSheet[]> {
  const raceId = String(race._id);
  // Only players: citizens (db/citizens/schema.ts) have no `raceId` or
  // `raceChoice`; those fields exist only on the player schema.
  const found = await PlayerModel.find({
    $or: [
      { raceId },
      { 'raceChoice.parents': next.slug },
      { 'raceChoice.staffTraits.race': next.slug },
    ],
  })
    .select('_id name slug raceId raceChoice')
    .lean<
      {
        _id: unknown;
        name?: string;
        slug?: string;
        raceId?: unknown;
        raceChoice?: ICitizenRaceChoice;
      }[]
    >();
  const sheets: ISheetRef[] = found.map((doc) => ({
    id: String(doc._id),
    name: doc.name || doc.slug || String(doc._id),
    slug: doc.slug,
    relation: String(doc.raceId) === raceId ? 'direct' : 'parent',
    raceChoice: doc.raceChoice,
  }));
  return findAffected(next, sheets);
}

/**
 * What a replacement writes: the document wins on everything, except for what
 * the document format has no field for, which is kept from the database: the
 * presentation phrase, the crest icons and the choice rules of a mixed race.
 * A point-based mixed race also keeps its history, speed and rules even when
 * the incoming data has them: replacing the rules would disable the race.
 */
export function effectiveRace(
  data: TRaceDocData,
  stored: Pick<
    TStored,
    'summary' | 'choiceRules' | 'crest' | 'managed' | 'history' | 'speed'
  > &
    Partial<Pick<TStored, 'subraces'>>
): TRaceDocData {
  const pointBased = hybridPointsOf(stored) !== null;
  return {
    ...data,
    ...(!data.summary && stored.summary ? { summary: stored.summary } : {}),
    ...(stored.crest ? { crest: stored.crest } : {}),
    ...(stored.subraces
      ? { subraces: keepSubraceCrests(data.subraces, stored.subraces) }
      : {}),
    ...(!data.choiceRules?.length && stored.choiceRules?.length
      ? { choiceRules: stored.choiceRules }
      : {}),
    ...(pointBased
      ? {
          choiceRules: stored.choiceRules,
          ...(stored.history ? { history: stored.history } : {}),
          ...(stored.speed ? { speed: stored.speed } : {}),
        }
      : {}),
  };
}

async function conflictOf(
  data: TRaceDocData
): Promise<{ conflict: IRaceConflict; stored: TStored } | null> {
  const stored = await RaceModel.findOne({ slug: data.slug }).lean<TStored>();
  if (!stored) return null;
  const affected = await affectedSheets(stored, data);
  const next = effectiveRace(data, stored);
  const diff = diffRaces(stored as TRaceShape, next);
  const removed = removedItems(stored as TRaceShape, diff);
  return {
    stored,
    conflict: {
      name: stored.name,
      managed: !!stored.managed,
      updatedAt: new Date(stored.updatedAt as Date).toISOString(),
      diff,
      removedSubraces: removed.subraces,
      removedEvolutions: removed.evolutions,
      removedLineages: removed.lineages,
      renamedTraits: removedTraits(stored as TRaceShape, data),
      affected,
      review: buildReview(stored as TRaceShape, next, affected),
    },
  };
}

/** Reads and reports; never writes. */
export async function previewRaceDoc(text: string): Promise<IRaceDocPreview> {
  const { data, issues, images } = await interpret(text);
  const found = data ? await conflictOf(data) : null;
  if (data && found) {
    const rows = await getHybridRows([data.slug]);
    for (const message of matrixImportWarnings(
      rows,
      found.stored as TRaceShape,
      data
    )) {
      issues.push({ level: 'warning', where: 'Herança Híbrida', message });
    }
    if (hybridPointsOf(found.stored) !== null) {
      issues.push({
        level: 'warning',
        where: 'Herança Híbrida',
        message:
          'As regras de escolha, a história e o deslocamento gravados são mantidos; o documento não os substitui.',
      });
    }
  }
  return { data, issues, images, conflict: found?.conflict ?? null };
}

// ── Apply ────────────────────────────────────────────────

export interface IApplyOptions {
  mode: 'create' | 'replace';
  expectedSlug: string;
  expectedUpdatedAt?: string;
  /** Required to replace a forum (non-managed) race: it stops being re-read. */
  confirmForumConversion?: boolean;
  user: string;
}

export interface IPendingImage {
  where: string;
  url: string;
  /** Any public https URL: converted through the art route. */
  convertible: boolean;
}

export interface IApplyResult {
  slug: string;
  created: boolean;
  /** Every image still at an external URL after the write. */
  pendingImages: IPendingImage[];
}

const compactImages = <T extends { image?: unknown }>(item: T): T => {
  if (item.image) return item;
  const { image: _image, ...rest } = item;
  void _image;
  return rest as T;
};

const artIds = (race: {
  crest?: string;
  images?: { url: string }[];
  subraces?: { crest?: string; image?: { url: string } }[];
  evolutions?: { image?: { url: string } }[];
}) =>
  uploadedImageIds([
    race.crest,
    ...(race.images ?? []).map((i) => i.url),
    ...(race.subraces ?? []).flatMap((s) => [s.crest, s.image?.url]),
    ...(race.evolutions ?? []).map((e) => e.image?.url),
  ]);

const pendingOf = (race: TRaceDocData) => {
  const out: IPendingImage[] = [];
  const check = (where: string, url?: string) => {
    if (url && !isStoredArt(url)) {
      out.push({ where, url, convertible: isConvertibleUrl(url) });
    }
  };
  check('race', race.images[0]?.url);
  for (const s of race.subraces) check(`sub:${s.slug}`, s.image?.url);
  for (const e of race.evolutions ?? []) check(`evo:${e.slug}`, e.image?.url);
  return out;
};

const duplicate = (error: unknown) =>
  !!error &&
  typeof error === 'object' &&
  (error as { code?: number }).code === 11000;

const EXISTS =
  'Essa raça já existe; use "Substituir" para trocá-la pelo documento.';

/**
 * Stateless: re-reads and re-interprets the text, never trusting the client's
 * preview. `replace` is conditional on the race not having changed since.
 */
export async function applyRaceDoc(
  text: string,
  options: IApplyOptions
): Promise<IApplyResult> {
  const { data, issues } = await interpret(text);
  if (!data || hasErrors(issues)) {
    throw new RaceDocError(
      'O documento tem erros; corrija e gere a prévia de novo.',
      422,
      'invalid-document',
      { issues }
    );
  }
  if (data.slug !== options.expectedSlug) {
    throw new RaceDocError(
      'O documento mudou de raça desde a prévia; gere a prévia de novo.',
      409,
      'slug-mismatch'
    );
  }

  const now = new Date();
  const doc = { ...data, managed: true };

  if (options.mode === 'create') {
    const taken = await RaceModel.exists({ slug: data.slug });
    if (taken) {
      throw new RaceDocError(EXISTS, 409, 'exists');
    }
    try {
      await RaceModel.create({ ...doc, importedAt: now });
    } catch (error) {
      if (duplicate(error)) {
        throw new RaceDocError(EXISTS, 409, 'exists');
      }
      throw error;
    }
    return { slug: data.slug, created: true, pendingImages: pendingOf(doc) };
  }

  const found = await conflictOf(doc);
  if (!found) {
    throw new RaceDocError(
      'Essa raça não existe mais; gere a prévia de novo.',
      404,
      'not-found'
    );
  }
  const { stored, conflict } = found;
  const expected = options.expectedUpdatedAt
    ? new Date(options.expectedUpdatedAt).getTime()
    : NaN;
  if (Number.isNaN(expected)) {
    throw new RaceDocError(
      'Faltou a data da prévia (expectedUpdatedAt).',
      400,
      'bad-input'
    );
  }
  if (new Date(stored.updatedAt as Date).getTime() !== expected) {
    throw new RaceDocError(
      'A raça mudou desde a prévia; gere a prévia de novo.',
      409,
      'stale'
    );
  }
  if (!stored.managed && options.confirmForumConversion !== true) {
    throw new RaceDocError(
      'Essa raça veio do fórum. Substituir pelo documento a converte em raça do documento e o fórum deixa de reimportá-la; confirme para continuar.',
      409,
      'needs-confirmation'
    );
  }
  if (conflict.affected.length > 0) {
    throw new RaceDocError(
      `Substituir deixaria ${conflict.affected.length} ficha(s) sem a sub-raça, evolução, linhagem ou habilidade que escolheram.`,
      409,
      'orphans',
      { affected: conflict.affected }
    );
  }

  const merged = effectiveRace(doc, stored);
  const replacement = {
    ...merged,
    subraces: merged.subraces.map(compactImages),
    ...(merged.evolutions
      ? { evolutions: merged.evolutions.map(compactImages) }
      : {}),
    importedAt: now,
    createdAt: stored.createdAt,
  };
  const before = await RaceModel.findOneAndReplace(
    { slug: data.slug, updatedAt: stored.updatedAt },
    replacement,
    { runValidators: true }
  );
  if (!before) {
    throw new RaceDocError(
      'A raça mudou desde a prévia; gere a prévia de novo.',
      409,
      'stale'
    );
  }
  const kept = artIds(merged);
  await deleteUnreferencedImages(
    [...artIds(stored)].filter((id) => !kept.has(id))
  );
  return {
    slug: data.slug,
    created: false,
    pendingImages: pendingOf(merged),
  };
}

// ── Art conversion ───────────────────────────────────────

const BLOCKED_MESSAGE = 'Endereço não permitido.';

/** Client-safe messages: never include resolved/internal addresses. */
function fetchError(error: SafeFetchError) {
  switch (error.reason) {
    case 'bad-url':
    case 'blocked-host':
      return new RaceDocError(BLOCKED_MESSAGE, 400, 'bad-url');
    case 'too-large':
      return new RaceDocError('A imagem passa de 10 MB.', 413, 'too-large');
    case 'bad-type':
      return new RaceDocError(
        'O endereço não devolveu uma imagem.',
        400,
        'bad-image'
      );
    default:
      return new RaceDocError(
        'Não consegui baixar a imagem desse endereço.',
        502,
        'fetch-failed'
      );
  }
}

/**
 * Downloads one external (public https) image, stores it and points the race to
 * it. The update only matches while the field still holds `url`; otherwise the
 * new image is deleted and the call is refused (409).
 * Intentionally works on forum (non-managed) races too: the "Converter"
 * strip exists for the old races.
 */
export async function convertRaceArt(
  slug: string,
  input: { where: unknown; url: unknown },
  user: string,
  opts: Pick<ISafeFetchOptions, 'fetchImpl' | 'resolve'> = {}
): Promise<{ url: string; imageId: string }> {
  const target = parseArtWhere(input.where);
  if (!target) {
    throw new RaceDocError('Imagem desconhecida.', 400, 'bad-input');
  }
  const url = input.url;
  if (typeof url !== 'string' || !isConvertibleUrl(url)) {
    throw new RaceDocError(BLOCKED_MESSAGE, 400, 'bad-url');
  }
  if (!(await RaceModel.exists({ slug }))) {
    throw new RaceDocError('Raça não encontrada.', 404, 'not-found');
  }

  let buffer: Buffer;
  try {
    ({ buffer } = await safeFetchImage(url, {
      timeoutMs: 20000,
      maxBytes: MAX_INPUT_BYTES,
      ...opts,
    }));
  } catch (error) {
    if (!(error instanceof SafeFetchError)) throw error;
    throw fetchError(error);
  }

  let created: { id: string };
  try {
    created = await createImage(buffer, user, { maxSide: 2000, quality: 90 });
  } catch (error) {
    if (error instanceof ImageUploadError) {
      throw new RaceDocError(error.message, error.status, 'bad-image');
    }
    throw error;
  }
  const stored = `/api/images/${created.id}`;

  const result =
    target.kind === 'race'
      ? await RaceModel.updateOne(
          { slug, 'images.0.url': url },
          { $set: { 'images.0.url': stored } }
        )
      : target.kind === 'sub'
        ? await RaceModel.updateOne(
            {
              slug,
              subraces: { $elemMatch: { slug: target.slug, 'image.url': url } },
            },
            { $set: { 'subraces.$.image.url': stored } }
          )
        : await RaceModel.updateOne(
            {
              slug,
              evolutions: {
                $elemMatch: { slug: target.slug, 'image.url': url },
              },
            },
            { $set: { 'evolutions.$.image.url': stored } }
          );
  if (result.matchedCount === 0) {
    await ImageModel.deleteOne({ _id: created.id });
    throw new RaceDocError(
      'A imagem mudou desde a prévia; gere a prévia de novo.',
      409,
      'stale'
    );
  }
  return { url: stored, imageId: created.id };
}
