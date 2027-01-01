import { createHash } from 'node:crypto';
import type { Model } from 'mongoose';

/**
 * Keeps a re-import from overwriting work done after the import. Each imported
 * record keeps the hash of what the importer wrote; a record that no longer
 * matches it was changed somewhere else and stays as it is, unless forced.
 */

export type TImportWrite = 'created' | 'updated' | 'unchanged' | 'kept';

export interface IImportResult {
  result: TImportWrite;
  /** Why the record was kept. */
  reason?: string;
}

export interface IImportOptions {
  force?: boolean;
  /** Reports what would happen, writes nothing. */
  dryRun?: boolean;
}

/** Written by the app around the imported content: never part of the hash. */
const APP_FIELDS = ['art'];
const VOLATILE = [
  '_id',
  '__v',
  'createdAt',
  'updatedAt',
  'importHash',
  ...APP_FIELDS,
];

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !VOLATILE.includes(key))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, sorted(item)])
  );
};

/** Both sides are cast by the schema, so defaults and key order do not count. */
function contentHash<T>(model: Model<T>, value: unknown): string {
  const cast = JSON.parse(JSON.stringify(new model(value).toObject()));
  return createHash('sha256')
    .update(JSON.stringify(sorted(cast)))
    .digest('hex');
}

export async function saveImported<T>(
  model: Model<T>,
  filter: Record<string, string>,
  data: T,
  {
    force = false,
    dryRun = false,
    locked,
  }: IImportOptions & {
    /** A reason to keep the stored record even if it matches its hash. */
    locked?: (stored: T) => string | undefined;
  } = {}
): Promise<IImportResult> {
  const importHash = contentHash(model, data);
  const doc = await model.findOne(filter);
  if (!doc) {
    if (!dryRun) await model.create({ ...data, importHash });
    return { result: 'created' };
  }

  const stored = doc.toObject() as T;
  const storedHash = contentHash(model, stored);
  if (storedHash === importHash) {
    if (!dryRun && doc.get('importHash') !== importHash) {
      // Through the collection: stamping must not move `updatedAt`.
      await model.collection.updateOne(
        { _id: doc._id as import('mongoose').Types.ObjectId },
        { $set: { importHash } }
      );
    }
    return { result: 'unchanged' };
  }

  if (!force) {
    const reason =
      locked?.(stored) ??
      (!doc.get('importHash')
        ? 'difere do importado e não há registro do que foi importado'
        : doc.get('importHash') !== storedHash
          ? 'editado depois da importação'
          : undefined);
    if (reason) return { result: 'kept', reason };
  }

  if (!dryRun) {
    const kept = APP_FIELDS.filter((field) => doc.get(field) !== undefined);
    doc.overwrite({
      ...data,
      ...Object.fromEntries(kept.map((field) => [field, doc.get(field)])),
      importHash,
      createdAt: doc.get('createdAt'),
    });
    await doc.save();
  }
  return { result: 'updated' };
}
