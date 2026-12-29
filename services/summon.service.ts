/** Summon species: every write goes through `validateSummon`. */
import { isValidObjectId, Types } from 'mongoose';
import CharacterClassModel from '../db/classes/classes';
import type IMonster from '../db/monsters/monster';
import MonsterModel from '../db/monsters/monsters';
import PlayerSummonModel from '../db/playerSummons/playerSummons';
import SummonModel from '../db/summons/summons';
import type {
  IAttachedMonster,
  ISummon,
  ISummonOrigin,
  ISummonOriginStatus,
  ISummonView,
  TUse,
} from '../db/summons/summon';
import { fold, slugify } from '../lib/raceDoc/text';
import { fromMonster } from '../lib/summon/fromMonster';
import { USE_LABELS, usesOf } from '../lib/summon/uses';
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

const STALE =
  'Esta espécie foi alterada depois que você a abriu (em outra aba ou por outra pessoa). Nada foi salvo e o que você escreveu continua aqui. Copie o que precisar, feche e abra a espécie de novo.';

/** The version the screen read; the body is the whole species. */
const isStale = (sent: unknown, stored: Date | undefined) =>
  !!stored &&
  !(
    typeof sent === 'string' && Date.parse(sent) === new Date(stored).getTime()
  );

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
  'categories',
  'habitat',
  'diet',
  'drops',
  'products',
  'overrides',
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
  'monsters',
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

const imagesOf = (summon: Pick<ISummon, 'icon' | 'forms' | 'overrides'>) => [
  summon.icon,
  ...(summon.forms ?? []).map((form) => form.image),
  ...Object.values(summon.overrides ?? {}).flatMap((use) =>
    Object.values(use?.forms ?? {}).map((form) => form.image)
  ),
];

const plain = <T = ISummonView>(value: unknown): T =>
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

const MONSTER_FIELDS =
  'slug name image description size combat stats proficiencies defenses senses languages traits actions bonusActions reactions drops dice';

/** The Bestiary monsters the forms point to, by id, in a single query. */
async function monstersOf(summons: ISummonView[]) {
  const ids = summons.flatMap((s) =>
    (s.forms ?? []).flatMap((form) => form.monster?.id ?? [])
  );
  const found = new Map<string, IAttachedMonster>();
  if (!ids.length) return found;
  const docs = await MonsterModel.find({
    _id: { $in: [...new Set(ids)].filter((id) => isValidObjectId(id)) },
  })
    .select(MONSTER_FIELDS)
    .lean<(IMonster & { _id: Types.ObjectId })[]>();
  for (const doc of docs) {
    found.set(String(doc._id), fromMonster(plain<IMonster>(doc)));
  }
  return found;
}

/** A lost reference leaves the form out; absent when nothing was found. */
function attached(
  summon: ISummonView,
  monsters: Map<string, IAttachedMonster>
): Pick<ISummonView, 'monsters'> {
  const entries = (summon.forms ?? []).flatMap((form) => {
    const monster = form.monster && monsters.get(form.monster.id);
    return monster ? [[form.id, monster] as const] : [];
  });
  return entries.length ? { monsters: Object.fromEntries(entries) } : {};
}

/**
 * Plain copies with `monsters`, `originStatus` and `formUsage`; the public read
 * strips the last two and the monsters of hidden forms (`redactSummon`). A
 * failed query throws: nothing is shown unchecked.
 */
export async function withStaffFields(docs: unknown[]): Promise<ISummonView[]> {
  const summons = docs.map((doc) => plain(doc));
  const [classes, usage, monsters] = await Promise.all([
    classesOf(summons),
    formUsageOf(summons),
    monstersOf(summons),
  ]);
  return summons.map((summon) => ({
    ...summon,
    ...attached(summon, monsters),
    ...(summon.origin
      ? { originStatus: originStatusOf(summon.origin, classes) }
      : {}),
    formUsage: usage.get(summon._id) ?? {},
  }));
}

/** The species of a catalog; without `categories` it is a summon only. */
export const catalogFilter = (use: TUse) =>
  use === 'summon'
    ? { $or: [{ categories: 'summon' }, { categories: null }] }
    : { categories: use };

/** The links of one use; without `category` a link is a summon. */
const linkFilter = (use: TUse) => ({
  category: use === 'animal' ? 'animal' : { $ne: 'animal' },
});

export async function getAllSummons(use: TUse = 'summon') {
  return withStaffFields(
    await SummonModel.find(catalogFilter(use)).sort({ name: 1 }).lean()
  );
}

export async function getSummonBySlug(slug: string, use: TUse = 'summon') {
  const doc = await SummonModel.findOne({ slug, ...catalogFilter(use) }).lean();
  if (!doc) return { success: false };
  const [data] = await withStaffFields([doc]);
  return { success: true, data };
}

export async function getSummonsBySlugs(slugs: string[], use: TUse = 'summon') {
  return withStaffFields(
    await SummonModel.find({
      slug: { $in: slugs },
      ...catalogFilter(use),
    }).lean()
  );
}

const slugTaken = (slug: string) =>
  new SummonConflictError(
    `Já existe uma espécie no endereço "${slug}". Use outro nome.`
  );

const registeredElsewhere = (
  species: { name: string; categories?: TUse[] },
  use: TUse
) =>
  new SummonConflictError(
    `"${species.name}" já está cadastrada em ${USE_LABELS[usesOf(species)[0]]}. Em vez de criar outra, edite essa espécie e marque também a categoria ${USE_LABELS[use]}.`
  );

/**
 * One registration per species: the same name or address in the other catalog
 * is refused, pointing to the category to mark.
 */
async function refuseTaken(name: string, slug: string, use: TUse) {
  const all = await SummonModel.find()
    .select('slug name categories')
    .lean<{ slug: string; name: string; categories?: TUse[] }[]>();
  const sameSlug = all.find((s) => s.slug === slug);
  if (sameSlug && usesOf(sameSlug).includes(use)) throw slugTaken(slug);
  const other =
    sameSlug ??
    all.find((s) => !usesOf(s).includes(use) && slugify(s.name) === slug);
  if (other) throw registeredElsewhere(other, use);
}

const fieldError = (path: string, message: string) =>
  new SummonError(`${path}: ${message}`, [{ path, message }]);

const recordOf = (body: unknown) => (body ?? {}) as Record<string, unknown>;

/** An empty list would silently read as "summon". */
function refuseNoCategory(sent: Record<string, unknown>) {
  if (Array.isArray(sent.categories) && !sent.categories.length) {
    throw fieldError('categories', 'Marque ao menos uma categoria.');
  }
}

/** `use` is the catalog creating it: an animal gets its category by default. */
export async function createSummon(body: unknown, use: TUse = 'summon') {
  const sent = recordOf(body);
  refuseNoCategory(sent);
  const summon = read(
    use === 'animal' && sent.categories == null && body
      ? { ...sent, categories: [use] }
      : body
  );
  if (!usesOf(summon).includes(use)) {
    throw fieldError('categories', `Marque a categoria ${USE_LABELS[use]}.`);
  }
  const slug = slugify(summon.name);
  if (!slug) throw fieldError('name', 'Use ao menos uma letra ou um número.');
  await refuseTaken(summon.name, slug, use);
  try {
    const doc = await SummonModel.create({ ...summon, slug });
    const [data] = await withStaffFields([doc]);
    return { success: true, data };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw slugTaken(slug);
    throw error;
  }
}

/** A use in which the species is linked to a player cannot be unmarked. */
async function refuseUnmarking(summonId: unknown, dropped: TUse[]) {
  for (const use of dropped) {
    const links = await PlayerSummonModel.countDocuments({
      summonId: summonId as Types.ObjectId,
      ...linkFilter(use),
    });
    if (links) {
      throw new SummonConflictError(
        `Não dá para desmarcar ${USE_LABELS[use]}: ${links} vínculo(s) com jogadores usam essa categoria. Desvincule-os antes.`
      );
    }
  }
}

/**
 * The body is the whole species, with the `updatedAt` it was read with (else
 * 409): an optional field left out is cleared. Only
 * `status` and `categories` are kept when absent, so that saving never
 * unpublishes nor moves it between catalogs by accident.
 */
export async function updateSummon(
  slug: string,
  body: unknown,
  use: TUse = 'summon'
) {
  const current = await SummonModel.findOne({
    slug,
    ...catalogFilter(use),
  }).lean();
  if (!current) return { success: false };
  const sent = recordOf(body);
  refuseNoCategory(sent);
  // Saving over a newer version could, among other things, reveal a form.
  if (isStale(sent.updatedAt, current.updatedAt)) {
    throw new SummonConflictError(STALE);
  }
  const summon = read({
    ...sent,
    status: sent.status ?? current.status,
    categories: sent.categories ?? current.categories,
  });
  const marked = usesOf(summon);
  await refuseUnmarking(
    current._id,
    usesOf(current).filter((u) => !marked.includes(u))
  );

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
    // Still the version checked above: another save may have come between.
    { _id: current._id, updatedAt: current.updatedAt },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { returnDocument: 'after', runValidators: true }
  ).lean();
  if (!doc) {
    if (await SummonModel.exists({ _id: current._id })) {
      throw new SummonConflictError(STALE);
    }
    return { success: false };
  }

  const images = new Set(imagesOf(summon));
  await deleteUnreferencedImages(
    uploadedImageIds(imagesOf(current).filter((url) => !images.has(url)))
  );
  const [data] = await withStaffFields([doc]);
  return { success: true, data };
}

/** Deletes the species itself: it leaves every catalog it is in. */
export async function removeSummon(slug: string, use: TUse = 'summon') {
  const current = await SummonModel.findOne({
    slug,
    ...catalogFilter(use),
  }).lean();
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

/** The shape the shared REST handlers read, for one catalog. */
export const speciesEntityService = (
  use: TUse
): IEntityService<ISummonView> => ({
  create: (body) => createSummon(body, use),
  getAll: () => getAllSummons(use),
  getBySlug: (slug) => getSummonBySlug(slug, use),
  getBySlugs: (slugs) => getSummonsBySlugs(slugs, use),
  update: (slug, body) => updateSummon(slug, body, use),
  remove: (slug) => removeSummon(slug, use),
});
