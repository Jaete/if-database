import Deity from '../db/deities/deities';
import type IDeity from '../db/deities/deity';
import type { IDevotionDeity } from '../lib/pantheon/devotion';
import {
  saveImported,
  type IImportOptions,
  type IImportResult,
} from './importGuard';

export async function getAllDeities() {
  return Deity.find()
    .sort({ name: 1 })
    .select('-__v -importHash')
    .lean<IDeity[]>();
}

/** What the Pantheon index shows and searches; the lore stays in the database. */
export async function getDeityCards() {
  return Deity.find()
    .select('-_id slug name image art titles portfolio domains.label orderName')
    .lean<
      (Pick<
        IDeity,
        'slug' | 'name' | 'image' | 'art' | 'titles' | 'portfolio' | 'orderName'
      > & { domains: { label: string }[] })[]
    >();
}

export async function getDeitySlugs() {
  const deities = await Deity.find()
    .select('-_id slug')
    .lean<{ slug: string }[]>();
  return deities.map((deity) => deity.slug);
}

/** What a character sheet needs of each deity. */
export async function getDevotionDeities() {
  return Deity.find()
    .sort({ name: 1 })
    .select('-_id slug name divineTrait')
    .lean<IDevotionDeity[]>();
}

export async function getDeityBySlug(slug: string) {
  return Deity.findOne({ slug }).select('-__v -importHash').lean<IDeity>();
}

/** Writes an imported deity by slug; see `importGuard` for what is kept. */
export async function saveImportedDeity(
  data: IDeity,
  options?: IImportOptions
): Promise<IImportResult> {
  return saveImported(Deity, { slug: data.slug }, data, {
    ...options,
    locked: (stored) =>
      stored.divineTrait?.needsReview === false
        ? 'o Traço Divino já foi aprovado'
        : undefined,
  });
}
