import Deity from '../db/deities/deities';
import type IDeity from '../db/deities/deity';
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
