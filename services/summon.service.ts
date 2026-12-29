/** Summon species: every write goes through `validateSummon`. */
import { Types } from 'mongoose';
import CharacterClassModel from '../db/classes/classes';
import PlayerSummonModel from '../db/playerSummons/playerSummons';
import SummonModel from '../db/summons/summons';
import type {
  ISummon,
  ISummonOrigin,
  ISummonOriginStatus,
  ISummonView,
} from '../db/summons/summon';
import { fold, slugify } from '../lib/raceDoc/text';
import {
  validateSummon,
  type ISummonError,
  type ISummonInput,
} from '../lib/summon/validate';
import type { IEntityService } from './createEntityService';
import { deleteUnreferencedImages, uploadedImageIds } from './image.service';

export class SummonError extends Error {
  constructor(
    message: string,
    public errors?: ISummonError[]
  ) {
    super(message);
    this.name = 'SummonError';
  }
}

/** The shared handlers answer 409 to this name. */
export class SummonConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SummonConflictError';
  }
}

/** Every field the validator may leave out, so a cleared one is removed. */
const OPTIONAL_FIELDS = [
  'title',
  'family',
  'nature',
  'element',
  'role',
  'icon',
  'summary',
  'description',
  'origin',
  'summoning',
] as const;

/** What the server owns: a screen may send a species back as it read it. */
const SERVER_FIELDS = [
  '_id',
  'slug',
  'createdAt',
  'updatedAt',
  '__v',
  'originStatus',
  'formUsage',
];

function read(body: unknown): ISummonInput {
  let input = body;
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const copy = { ...(body as Record<string, unknown>) };
    for (const key of SERVER_FIELDS) delete copy[key];
    input = copy;
  }
  const result = validateSummon(input);
  if (result.ok) return result.summon;
  const message = result.errors
    .map(({ path, message }) => (path ? `${path}: ${message}` : message))
    .join('; ');
  throw new SummonError(message, result.errors);
}

const imagesOf = (summon: Pick<ISummon, 'icon' | 'forms'>) => [
  summon.icon,
  ...(summon.forms ?? []).map((form) => form.image),
];

const plain = (value: unknown): ISummonView =>
  JSON.parse(JSON.stringify(value));

interface IClassRefs {
  slug: string;
  archetypes?: { slug: string }[];
  kit?: { archetypes?: { id: string; name: string; status: string }[] };
}

/** By id or by name: either one is enough to give a reserved slot away. */
function namesReserved(origin: ISummonOrigin, klass?: IClassRefs): boolean {
  const { archetypeSlug: slug, archetypeName: name } = origin;
  return !!klass?.kit?.archetypes?.some(
    (a) =>
      a.status === 'reserved' &&
      ((!!slug && fold(a.id) === fold(slug)) ||
        (!!name && fold(a.name) === fold(name)))
  );
}

function originStatusOf(
  origin: ISummonOrigin,
  classes: IClassRefs[]
): ISummonOriginStatus {
  const klass = classes.find((c) => c.slug === origin.classSlug);
  const slug = origin.archetypeSlug;
  return {
    classRegistered: !!klass,
    ...(slug || origin.archetypeName
      ? {
          archetypeRegistered:
            !!slug &&
            (!!klass?.archetypes?.some((a) => a.slug === slug) ||
              !!klass?.kit?.archetypes?.some((a) => a.id === slug)),
          archetypeReserved: namesReserved(origin, klass),
        }
      : {}),
  };
}

async function classesOf(summons: ISummonView[]): Promise<IClassRefs[]> {
  const slugs = summons.flatMap((s) => s.origin?.classSlug ?? []);
  if (!slugs.length) return [];
  return CharacterClassModel.find({ slug: { $in: slugs } })
    .select(
      'slug archetypes.slug kit.archetypes.id kit.archetypes.name kit.archetypes.status'
    )
    .lean<IClassRefs[]>();
}

/** Links per species and form, in a single aggregation. */
async function formUsageOf(summons: ISummonView[]) {
  const usage = new Map<string, Record<string, number>>();
  if (!summons.length) return usage;
  const groups = await PlayerSummonModel.aggregate<{
    _id: { summonId: Types.ObjectId; formId: string };
    links: number;
  }>([
    {
      $match: {
        summonId: { $in: summons.map((s) => new Types.ObjectId(s._id)) },
      },
    },
    {
      $group: {
        _id: { summonId: '$summonId', formId: '$formId' },
        links: { $sum: 1 },
      },
    },
  ]);
  for (const { _id, links } of groups) {
    const id = String(_id.summonId);
    usage.set(id, { ...usage.get(id), [_id.formId]: links });
  }
  return usage;
}

/**
 * Plain copies with `originStatus` and `formUsage`; the public read strips both
 * (`redactSummon`). A failed query throws: nothing is shown unchecked.
 */
export async function withStaffFields(docs: unknown[]): Promise<ISummonView[]> {
  const summons = docs.map(plain);
  const [classes, usage] = await Promise.all([
    classesOf(summons),
    formUsageOf(summons),
  ]);
  return summons.map((summon) => ({
    ...summon,
    ...(summon.origin
      ? { originStatus: originStatusOf(summon.origin, classes) }
      : {}),
    formUsage: usage.get(summon._id) ?? {},
  }));
}

export async function getAllSummons() {
  return withStaffFields(await SummonModel.find().sort({ name: 1 }).lean());
}

export async function getSummonBySlug(slug: string) {
  const doc = await SummonModel.findOne({ slug }).lean();
  if (!doc) return { success: false };
  const [data] = await withStaffFields([doc]);
  return { success: true, data };
}

export async function getSummonsBySlugs(slugs: string[]) {
  return withStaffFields(
    await SummonModel.find({ slug: { $in: slugs } }).lean()
  );
}

const slugTaken = (slug: string) =>
  new SummonConflictError(
    `Já existe uma espécie no endereço "${slug}". Use outro nome.`
  );

export async function createSummon(body: unknown) {
  const summon = read(body);
  const slug = slugify(summon.name);
  if (!slug) {
    throw new SummonError('name: Use ao menos uma letra ou um número.', [
      { path: 'name', message: 'Use ao menos uma letra ou um número.' },
    ]);
  }
  if (await SummonModel.exists({ slug })) throw slugTaken(slug);
  try {
    const doc = await SummonModel.create({ ...summon, slug });
    const [data] = await withStaffFields([doc]);
    return { success: true, data };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw slugTaken(slug);
    throw error;
  }
}

/**
 * The body is the whole species: an optional field left out is cleared. Only
 * `status` is kept when absent, so that saving never unpublishes by accident.
 */
export async function updateSummon(slug: string, body: unknown) {
  const current = await SummonModel.findOne({ slug }).lean();
  if (!current) return { success: false };
  const sent = (body ?? {}) as Record<string, unknown>;
  const summon = read({ ...sent, status: sent.status ?? current.status });

  const kept = new Set(summon.forms.map((form) => form.id));
  const removed = current.forms.filter((form) => !kept.has(form.id));
  if (removed.length) {
    const inUse = await PlayerSummonModel.find({
      summonId: current._id,
      formId: { $in: removed.map((form) => form.id) },
    })
      .select('formId')
      .lean();
    if (inUse.length) {
      const names = removed
        .filter((form) => inUse.some((link) => link.formId === form.id))
        .map((form) => `"${form.name}"`)
        .join(', ');
      throw new SummonConflictError(
        `Não dá para remover a forma ${names}: ${inUse.length} vínculo(s) a usam. Troque a forma deles antes.`
      );
    }
  }

  const set: Record<string, unknown> = { ...summon };
  delete set.slug;
  const unset = Object.fromEntries(
    OPTIONAL_FIELDS.filter((key) => !(key in summon)).map((key) => [key, 1])
  );
  const doc = await SummonModel.findOneAndUpdate(
    { _id: current._id },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { returnDocument: 'after', runValidators: true }
  ).lean();
  if (!doc) return { success: false };

  const images = new Set(imagesOf(summon));
  await deleteUnreferencedImages(
    uploadedImageIds(imagesOf(current).filter((url) => !images.has(url)))
  );
  const [data] = await withStaffFields([doc]);
  return { success: true, data };
}

export async function removeSummon(slug: string) {
  const current = await SummonModel.findOne({ slug }).lean();
  if (!current) return { success: false };
  const links = await PlayerSummonModel.countDocuments({
    summonId: current._id,
  });
  if (links) {
    throw new SummonConflictError(
      `Esta espécie tem ${links} vínculo(s) com jogadores. Desvincule-os antes de excluir.`
    );
  }
  await SummonModel.deleteOne({ _id: current._id });
  await deleteUnreferencedImages(uploadedImageIds(imagesOf(current)));
  return { success: true };
}

/** The shape the shared REST handlers read. */
export const summonEntityService: IEntityService<ISummonView> = {
  create: createSummon,
  getAll: getAllSummons,
  getBySlug: getSummonBySlug,
  getBySlugs: getSummonsBySlugs,
  update: updateSummon,
  remove: removeSummon,
};
