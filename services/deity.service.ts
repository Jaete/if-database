import { isDeepStrictEqual } from 'node:util';
import Deity from '../db/deities/deities';
import type IDeity from '../db/deities/deity';

export type TDeityWrite = 'created' | 'updated' | 'unchanged';

export async function getAllDeities() {
  return Deity.find().sort({ name: 1 }).select('-__v').lean<IDeity[]>();
}

export async function getDeityBySlug(slug: string) {
  return Deity.findOne({ slug }).select('-__v').lean<IDeity>();
}

/** Writes an imported deity by slug, only when something differs. */
export async function saveImportedDeity(data: IDeity): Promise<TDeityWrite> {
  const doc = await Deity.findOne({ slug: data.slug });
  if (!doc) {
    await Deity.create(data);
    return 'created';
  }
  // Both sides cast by the schema, so defaults and key order do not count.
  const plain = (value: IDeity) =>
    JSON.parse(
      JSON.stringify(new Deity(value).toObject(), (key, item) =>
        ['_id', '__v', 'createdAt', 'updatedAt'].includes(key)
          ? undefined
          : item
      )
    );
  if (isDeepStrictEqual(plain(doc.toObject()), plain(data))) return 'unchanged';
  doc.overwrite({ ...data, createdAt: doc.get('createdAt') });
  await doc.save();
  return 'updated';
}
