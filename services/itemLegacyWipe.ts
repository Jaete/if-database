import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose, { type mongo } from 'mongoose';
import { isUploadedImageUrl } from '../lib/imageUrl';
import {
  SLOT_KEYS,
  sanitizeEquipment,
  type IItemSnapshot,
} from '../lib/sheetItems';

/**
 * Wipe of the OLD t17 (Loja de Armas) catalog, kept apart from the importer on
 * purpose: the importer never deletes (it only flags `offShop`). Everything
 * here is injected (collections, client) so tests run on `zz_test_*`.
 *
 * Scope is strictly `source.source: 'forum'` + `source.topic: 't17'`. Never
 * touches players, item effects, adventures, sheet audits or other shops, and
 * never drops uploaded images (the old t17 has none).
 */

// The driver's own BSON (same copy mongoose uses): `bson` is not a declared dep.
const { EJSON } = mongoose.mongo.BSON;

export const LEGACY_TOPIC = 't17';
export const EXPECTED_CATEGORIES = 19;
export const EXPECTED_ITEMS = 155;

/** The keys of the 19 old t17 categories; anything else aborts the wipe. */
export const LEGACY_CATEGORY_KEYS: readonly string[] = [
  't17:arcos',
  't17:armas-de-haste',
  't17:bastardas',
  't17:bastoes',
  't17:bestas',
  't17:boomerang',
  't17:cajados',
  't17:espadas',
  't17:facas',
  't17:garras',
  't17:instrumentos',
  't17:machados',
  't17:rifles',
  't17:foices',
  't17:caneleiras',
  't17:rapieras',
  't17:armas-de-fogo-antigas-e-modernas',
  't17:pistolas',
  't17:fuzil',
];

export interface IWipeCollections {
  items: mongo.Collection<mongo.Document>;
  categories: mongo.Collection<mongo.Document>;
  effects: mongo.Collection<mongo.Document>;
  players: mongo.Collection<mongo.Document>;
  /** Every other collection to scan for references (history included). */
  others: mongo.Collection<mongo.Document>[];
  client: mongo.MongoClient;
}

export interface IWipeOptions {
  expectCategories?: number;
  expectItems?: number;
  /** Test hook: overrides the detected transaction support. */
  supportsTransactions?: boolean;
}

type Doc = mongo.Document;

export interface ISheetCopy {
  /** `hand`, `inventory[2]`... */
  where: string;
  itemId: string;
  hasSnapshot: boolean;
}

export interface ISheetImpact {
  sheetId: string;
  copies: ISheetCopy[];
  /** `sanitizeEquipment(stored, stored, emptyCatalog)` keeps every copy. */
  proof: { ok: boolean; error?: string };
}

export interface IOtherRef {
  collection: string;
  docId: string;
  count: number;
}

export interface IStoreCounts {
  categories: number;
  items: number;
}

export interface IStateSnapshot {
  stores: Record<string, IStoreCounts>;
  effects: { count: number; idsHash: string };
  equipmentHash: string;
  sheets: number;
}

export interface IWipePlan {
  categories: Doc[];
  items: Doc[];
  categoryCounts: { key: string; items: number }[];
  curated: { slug: string; curatedFields: unknown }[];
  sheets: ISheetImpact[];
  /** References outside `sheetaudits` (expected: none). */
  otherRefs: IOtherRef[];
  /** `sheetaudits` mentions: untouched history. */
  history: IOtherRef[];
  /** Uploaded (app) images referenced by the set (expected: none). */
  appImages: string[];
  expected: { categories: number; items: number };
  locks: string[];
  before: IStateSnapshot;
  /** Whether the cluster can run the delete in a transaction. */
  supportsTransactions: boolean;
}

const HEX24 = /[0-9a-f]{24}/g;
const HISTORY_COLLECTIONS = new Set(['sheetaudits']);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const idOf = (doc: Doc): string => String(doc._id);
const sha = (text: string) =>
  crypto.createHash('sha256').update(text).digest('hex');

/** Canonical content of a doc (ids and dates included, nothing relaxed). */
const canon = (doc: Doc): string => EJSON.stringify(doc, { relaxed: false });

/** One hash for a whole set of docs: order-free, content-sensitive. */
const fingerprint = (docs: Doc[]): string =>
  sha(
    docs
      .map((d) => `${idOf(d)}=${canon(d)}`)
      .sort()
      .join('\n')
  );

// ─── Snapshot of everything that must NOT change ───────────────────────────

async function storeCounts(
  c: IWipeCollections
): Promise<Record<string, IStoreCounts>> {
  const stores: Record<string, IStoreCounts> = {};
  const bump = (topic: unknown, field: keyof IStoreCounts) => {
    const key = String(topic);
    stores[key] ??= { categories: 0, items: 0 };
    stores[key][field] += 1;
  };
  for await (const d of c.categories.find({}, { projection: { source: 1 } })) {
    bump((d.source as Doc | undefined)?.topic, 'categories');
  }
  for await (const d of c.items.find({}, { projection: { source: 1 } })) {
    bump((d.source as Doc | undefined)?.topic, 'items');
  }
  return stores;
}

export async function snapshotState(
  c: IWipeCollections
): Promise<IStateSnapshot> {
  const effectIds: string[] = [];
  for await (const d of c.effects.find({}, { projection: { _id: 1 } })) {
    effectIds.push(idOf(d));
  }
  effectIds.sort();
  const hash = crypto.createHash('sha256');
  let sheets = 0;
  for await (const p of c.players
    .find({}, { projection: { equipment: 1 } })
    .sort({ _id: 1 })) {
    sheets += 1;
    hash.update(`${idOf(p)}:${EJSON.stringify(p.equipment ?? null)}\n`);
  }
  return {
    stores: await storeCounts(c),
    effects: { count: effectIds.length, idsHash: sha(effectIds.join(',')) },
    equipmentHash: hash.digest('hex'),
    sheets,
  };
}

// ─── Plan (read only) ──────────────────────────────────────────────────────

function copiesOf(equipment: unknown, ids: Set<string>): ISheetCopy[] {
  if (!isRecord(equipment)) return [];
  const out: ISheetCopy[] = [];
  const add = (where: string, raw: unknown) => {
    if (
      isRecord(raw) &&
      typeof raw.itemId === 'string' &&
      ids.has(raw.itemId)
    ) {
      out.push({
        where,
        itemId: raw.itemId,
        hasSnapshot: isRecord(raw.snapshot),
      });
    }
  };
  for (const slot of SLOT_KEYS) add(slot, equipment[slot]);
  if (Array.isArray(equipment.inventory)) {
    equipment.inventory.forEach((line, n) => add(`inventory[${n}]`, line));
  }
  return out;
}

/** The copies the sheet holds, as `where -> itemId + snapshot + extras`. */
function copyMap(equipment: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!isRecord(equipment)) return map;
  const take = (where: string, raw: unknown) => {
    if (isRecord(raw) && typeof raw.itemId === 'string') {
      map.set(where, JSON.stringify([raw.itemId, raw.snapshot ?? null]));
    }
  };
  for (const slot of SLOT_KEYS) take(slot, equipment[slot]);
  if (Array.isArray(equipment.inventory)) {
    equipment.inventory.forEach((line, n) => take(`inventory[${n}]`, line));
  }
  return map;
}

function proveSheet(equipment: unknown): { ok: boolean; error?: string } {
  if (!isRecord(equipment)) return { ok: false, error: 'sem equipment' };
  try {
    const out = sanitizeEquipment(
      equipment,
      equipment,
      new Map<string, IItemSnapshot>()
    );
    const before = copyMap(equipment);
    const after = copyMap(out);
    for (const [where, value] of before) {
      if (after.get(where) !== value) {
        return { ok: false, error: `cópia em ${where} mudou ao sanear` };
      }
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function scanOthers(
  c: IWipeCollections,
  ids: Set<string>
): Promise<{ refs: IOtherRef[]; history: IOtherRef[] }> {
  const refs: IOtherRef[] = [];
  const history: IOtherRef[] = [];
  for (const col of c.others) {
    for await (const doc of col.find({})) {
      const hits = (EJSON.stringify(doc).match(HEX24) ?? []).filter((h) =>
        ids.has(h)
      );
      if (hits.length === 0) continue;
      const ref = {
        collection: col.collectionName,
        docId: idOf(doc),
        count: hits.length,
      };
      (HISTORY_COLLECTIONS.has(col.collectionName) ? history : refs).push(ref);
    }
  }
  return { refs, history };
}

export async function planWipe(
  c: IWipeCollections,
  options: IWipeOptions = {}
): Promise<IWipePlan> {
  const expected = {
    categories: options.expectCategories ?? EXPECTED_CATEGORIES,
    items: options.expectItems ?? EXPECTED_ITEMS,
  };
  const filter = { 'source.topic': LEGACY_TOPIC };
  const categories = await c.categories.find(filter).sort({ key: 1 }).toArray();
  const items = await c.items.find(filter).sort({ slug: 1 }).toArray();
  const locks: string[] = [];

  if (categories.length !== expected.categories) {
    locks.push(
      `categorias t17: ${categories.length} (esperado ${expected.categories})`
    );
  }
  if (items.length !== expected.items) {
    locks.push(`itens t17: ${items.length} (esperado ${expected.items})`);
  }

  const catIds = new Set(categories.map(idOf));
  const catKeys = new Set(categories.map((d) => String(d.key)));
  for (const cat of categories) {
    if (cat.columnDefs !== undefined) {
      locks.push(
        `categoria ${cat.key} tem columnDefs: o import v2 do t17 já entrou`
      );
    }
    if (!LEGACY_CATEGORY_KEYS.includes(String(cat.key))) {
      locks.push(`categoria ${cat.key} fora da lista fixa das chaves antigas`);
    }
    if ((cat.source as Doc | undefined)?.source !== 'forum') {
      locks.push(`categoria ${cat.key} não é do fórum`);
    }
  }
  for (const item of items) {
    if (!catIds.has(String(item.categoryId))) {
      locks.push(`item ${item.slug} aponta para categoria fora do conjunto`);
    }
    if (!LEGACY_CATEGORY_KEYS.includes(String(item.categoryKey))) {
      locks.push(
        `item ${item.slug} com categoryKey ${item.categoryKey} fora da lista fixa`
      );
    }
    if ((item.source as Doc | undefined)?.source !== 'forum') {
      locks.push(`item ${item.slug} não é do fórum`);
    }
  }
  // Items of these categories that the topic filter missed would be orphaned.
  const itemIds = new Set(items.map(idOf));
  const strays = await c.items
    .find({ categoryId: { $in: categories.map((d) => d._id) } })
    .toArray();
  for (const s of strays) {
    if (!itemIds.has(idOf(s))) {
      locks.push(`item ${s.slug} está numa categoria t17 mas não é do t17`);
    }
  }

  const perCategory = new Map<string, number>();
  for (const item of items) {
    const k = String(item.categoryKey);
    perCategory.set(k, (perCategory.get(k) ?? 0) + 1);
  }
  const categoryCounts = [...catKeys]
    .sort()
    .map((key) => ({ key, items: perCategory.get(key) ?? 0 }));

  const curated = items
    .filter((d) => Array.isArray(d.curatedFields) && d.curatedFields.length > 0)
    .map((d) => ({ slug: String(d.slug), curatedFields: d.curatedFields }));
  for (const cat of categories) {
    if (Array.isArray(cat.curatedFields) && cat.curatedFields.length > 0) {
      curated.push({
        slug: `categoria ${cat.key}`,
        curatedFields: cat.curatedFields,
      });
    }
  }

  const allIds = new Set([...catIds, ...itemIds]);
  const sheets: ISheetImpact[] = [];
  for await (const p of c.players.find({})) {
    const copies = copiesOf(p.equipment, itemIds);
    if (copies.length === 0) continue;
    const proof = proveSheet(p.equipment);
    if (copies.some((x) => !x.hasSnapshot)) {
      proof.ok = false;
      proof.error = 'cópia sem retrato (snapshot)';
    }
    sheets.push({ sheetId: idOf(p), copies, proof });
    if (!proof.ok) {
      locks.push(
        `ficha ${idOf(p)} não sanitiza sem o catálogo: ${proof.error}`
      );
    }
  }

  const { refs, history } = await scanOthers(c, allIds);
  if (refs.length > 0) {
    locks.push(`${refs.length} documento(s) de outras coleções citam o t17`);
  }

  const images = new Set<string>();
  for (const d of items) {
    if (typeof d.icon === 'string' && isUploadedImageUrl(d.icon))
      images.add(d.icon);
  }
  for (const d of categories) {
    if (typeof d.banner === 'string' && isUploadedImageUrl(d.banner)) {
      images.add(d.banner);
    }
  }

  return {
    categories,
    items,
    categoryCounts,
    curated,
    sheets,
    otherRefs: refs,
    history,
    appImages: [...images],
    expected,
    locks,
    before: await snapshotState(c),
    supportsTransactions:
      options.supportsTransactions ?? (await supportsTransactions(c.client)),
  };
}

// ─── Backup ────────────────────────────────────────────────────────────────

export interface IBackupFile {
  kind: 'items-t17-legacy';
  createdAt: string;
  counts: { categories: number; items: number };
  categories: Doc[];
  items: Doc[];
}

const writeBackup = (dir: string, categories: Doc[], items: Doc[]): string => {
  fs.mkdirSync(dir, { recursive: true });
  const iso = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `items-t17-legacy-${iso}.json`);
  const body: IBackupFile = {
    kind: 'items-t17-legacy',
    createdAt: new Date().toISOString(),
    counts: { categories: categories.length, items: items.length },
    categories,
    items,
  };
  fs.writeFileSync(
    file,
    EJSON.stringify(body as unknown as Doc, undefined, 2, {
      relaxed: false,
    })
  );
  return file;
};

export function readBackup(file: string): IBackupFile {
  const parsed = EJSON.parse(fs.readFileSync(file, 'utf8'), {
    relaxed: false,
  }) as IBackupFile;
  if (
    !parsed ||
    parsed.kind !== 'items-t17-legacy' ||
    !Array.isArray(parsed.categories) ||
    !Array.isArray(parsed.items)
  ) {
    throw new Error('Arquivo de backup inválido.');
  }
  return parsed;
}

// ─── Transactions ──────────────────────────────────────────────────────────

export async function supportsTransactions(
  client: mongo.MongoClient
): Promise<boolean> {
  const hello = await client.db('admin').command({ hello: 1 });
  return Boolean(hello.setName) || hello.msg === 'isdbgrid';
}

/** Runs `fn` in a transaction when supported, else plainly. */
async function inTransaction(
  client: mongo.MongoClient,
  fn: (session: mongo.ClientSession | undefined) => Promise<void>,
  supported?: boolean
): Promise<boolean> {
  if (!(supported ?? (await supportsTransactions(client)))) {
    await fn(undefined);
    return false;
  }
  const session = client.startSession();
  try {
    await session.withTransaction(async () => fn(session));
  } finally {
    await session.endSession();
  }
  return true;
}

// ─── Apply ─────────────────────────────────────────────────────────────────

export interface IWipeResult {
  ok: boolean;
  backupFile: string;
  transaction: boolean;
  failures: string[];
  after: IStateSnapshot | null;
  /** Set when the delete step itself threw. */
  deleteError: string | null;
  /** Exact command that restores the backup. */
  restoreCommand: string;
  /** What to do next when something went wrong. */
  guidance: string[];
}

export interface IApplyOptions {
  backupDir: string;
  /** Real `goneItemIds` in the CLI; a collection-based default otherwise. */
  goneIds?: (equipment: unknown) => Promise<string[]>;
  /** Required to delete on a cluster without transactions. */
  allowNoTransaction?: boolean;
}

export const restoreCommandFor = (file: string): string =>
  `npm run wipe:t17 -- --restore "${file}" --apply`;

const NO_TRANSACTION_NOTE =
  'Sem transação, a restauração parcial pode colidir com o que sobrou do t17 e o restore recusa por colisão. Nesse caso, apague só o que sobrou do t17 (documentos com source.topic "t17" em itemcategories e items) e rode o restore de novo.';

const liveSet = async (
  c: IWipeCollections,
  session?: mongo.ClientSession
): Promise<{ cats: Doc[]; items: Doc[] }> => {
  const filter = { 'source.topic': LEGACY_TOPIC };
  return {
    cats: await c.categories.find(filter, { session }).toArray(),
    items: await c.items.find(filter, { session }).toArray(),
  };
};

export async function applyWipe(
  c: IWipeCollections,
  plan: IWipePlan,
  options: IApplyOptions
): Promise<IWipeResult> {
  if (plan.locks.length > 0) {
    throw new Error(`Wipe travado: ${plan.locks.join('; ')}`);
  }
  if (!plan.supportsTransactions && !options.allowNoTransaction) {
    throw new Error(
      'Este cluster não suporta transações: nada foi apagado. Confirme com --allow-no-transaction se aceita apagar sem transação.'
    );
  }

  // (1) The live set must still be what the user saw in the dry-run.
  const live = await liveSet(c);
  if (
    live.cats.length !== plan.categories.length ||
    live.items.length !== plan.items.length ||
    fingerprint(live.cats) !== fingerprint(plan.categories) ||
    fingerprint(live.items) !== fingerprint(plan.items)
  ) {
    throw new Error(
      'O t17 mudou desde o dry-run (ids, updatedAt, conteúdo ou contagem): nada foi apagado. Rode um novo dry-run.'
    );
  }

  // (2) Backup from the LIVE docs, read back and compared by content.
  const backupFile = writeBackup(options.backupDir, live.cats, live.items);
  const back = readBackup(backupFile);
  if (
    back.categories.length !== live.cats.length ||
    back.items.length !== live.items.length ||
    fingerprint(back.categories) !== fingerprint(live.cats) ||
    fingerprint(back.items) !== fingerprint(live.items)
  ) {
    throw new Error(
      'Backup relido diverge dos documentos vivos: nada foi apagado.'
    );
  }

  const before = await snapshotState(c);
  const itemIds = live.items.map((d) => d._id);
  const catIds = live.cats.map((d) => d._id);
  const restoreCommand = restoreCommandFor(backupFile);

  // (3) Items first, then categories; live == backup is rechecked right
  // before the delete (inside the transaction when there is one).
  let transaction = false;
  let deleteError: string | null = null;
  try {
    transaction = await inTransaction(
      c.client,
      async (session) => {
        const now = await liveSet(c, session);
        if (
          fingerprint(now.cats) !== fingerprint(back.categories) ||
          fingerprint(now.items) !== fingerprint(back.items)
        ) {
          throw new ChangedError();
        }
        await c.items.deleteMany({ _id: { $in: itemIds } }, { session });
        await c.categories.deleteMany({ _id: { $in: catIds } }, { session });
      },
      plan.supportsTransactions
    );
  } catch (error) {
    if (error instanceof ChangedError) {
      throw new Error(
        'O t17 mudou entre o backup e o delete: nada foi apagado. Rode um novo dry-run.'
      );
    }
    deleteError = error instanceof Error ? error.message : String(error);
  }

  // (4) Verification (also after a failed delete: shows what is left).
  const failures = await verifyAfter(c, plan, before, options.goneIds);
  const guidance: string[] = [];
  if (deleteError !== null) {
    failures.unshift(`o delete falhou: ${deleteError}`);
    guidance.push(
      'O t17 pode estar parcialmente apagado. O backup está salvo.',
      `Para restaurar: ${restoreCommand}`,
      NO_TRANSACTION_NOTE
    );
  } else if (failures.length > 0) {
    guidance.push(`Para restaurar: ${restoreCommand}`);
  }
  return {
    ok: failures.length === 0,
    backupFile,
    transaction,
    failures,
    after: await snapshotState(c),
    deleteError,
    restoreCommand,
    guidance,
  };
}

class ChangedError extends Error {}

async function verifyAfter(
  c: IWipeCollections,
  plan: IWipePlan,
  before: IStateSnapshot,
  goneIds?: (equipment: unknown) => Promise<string[]>
): Promise<string[]> {
  const failures: string[] = [];
  const after = await snapshotState(c);

  const t17 = after.stores[LEGACY_TOPIC] ?? { categories: 0, items: 0 };
  if (t17.categories !== 0 || t17.items !== 0) {
    failures.push(
      `t17 restante: ${t17.categories}/${t17.items} (esperado 0/0)`
    );
  }
  const topics = new Set([
    ...Object.keys(before.stores),
    ...Object.keys(after.stores),
  ]);
  for (const topic of topics) {
    if (topic === LEGACY_TOPIC) continue;
    const b = before.stores[topic] ?? { categories: 0, items: 0 };
    const a = after.stores[topic] ?? { categories: 0, items: 0 };
    if (a.categories !== b.categories || a.items !== b.items) {
      failures.push(
        `loja ${topic}: ${b.categories}/${b.items} antes, ${a.categories}/${a.items} depois`
      );
    }
  }
  if (
    after.effects.count !== before.effects.count ||
    after.effects.idsHash !== before.effects.idsHash
  ) {
    failures.push('efeitos mudaram');
  }
  if (after.equipmentHash !== before.equipmentHash) {
    failures.push('o equipment das fichas mudou');
  }

  // Every copy of an affected sheet must now read as "fora do catálogo".
  const gone =
    goneIds ??
    (async (equipment: unknown) => {
      const ids = new Set<string>();
      for (const copy of copiesOf(equipment, new Set(plan.items.map(idOf)))) {
        ids.add(copy.itemId);
      }
      const present = await c.items
        .find({ offShop: { $ne: true } }, { projection: { _id: 1 } })
        .toArray();
      const here = new Set(present.map(idOf));
      return [...ids].filter((id) => !here.has(id));
    });
  const byId = new Map<string, Doc>();
  for await (const p of c.players.find({}, { projection: { equipment: 1 } })) {
    byId.set(idOf(p), p);
  }
  for (const sheet of plan.sheets) {
    const p = byId.get(sheet.sheetId);
    const returned = new Set(await gone(p?.equipment));
    const missing = sheet.copies.filter((x) => !returned.has(x.itemId));
    if (missing.length > 0) {
      failures.push(
        `ficha ${sheet.sheetId}: ${missing.length} cópia(s) sem a marca "fora do catálogo"`
      );
    }
  }
  return failures;
}

// ─── Restore ───────────────────────────────────────────────────────────────

export interface IRestorePlan {
  file: string;
  categories: Doc[];
  items: Doc[];
  conflicts: string[];
}

export async function planRestore(
  c: IWipeCollections,
  file: string
): Promise<IRestorePlan> {
  const back = readBackup(file);
  const conflicts: string[] = [];

  // Scope: only the old t17, nothing else may be reinserted.
  const inScope = (d: Doc) =>
    (d.source as Doc | undefined)?.source === 'forum' &&
    (d.source as Doc | undefined)?.topic === LEGACY_TOPIC;
  if (
    !back.counts ||
    Number(back.counts.categories) !== back.categories.length ||
    Number(back.counts.items) !== back.items.length
  ) {
    conflicts.push('contagens do arquivo não batem com o conteúdo');
  }
  const catById = new Map<string, Doc>();
  const seenKeys = new Set<string>();
  for (const cat of back.categories) {
    const key = String(cat.key);
    if (!inScope(cat)) {
      conflicts.push(`categoria ${key} fora do escopo (forum/t17)`);
    }
    if (!LEGACY_CATEGORY_KEYS.includes(key)) {
      conflicts.push(`categoria ${key} fora da lista fixa das chaves antigas`);
    }
    if (seenKeys.has(key)) conflicts.push(`categoria ${key} repetida`);
    seenKeys.add(key);
    catById.set(idOf(cat), cat);
  }
  const seenItems = new Set<string>();
  for (const item of back.items) {
    const slug = String(item.slug);
    if (!inScope(item))
      conflicts.push(`item ${slug} fora do escopo (forum/t17)`);
    if (!LEGACY_CATEGORY_KEYS.includes(String(item.categoryKey))) {
      conflicts.push(
        `item ${slug} com categoryKey ${item.categoryKey} fora da lista fixa`
      );
    }
    if (seenItems.has(idOf(item))) conflicts.push(`item ${slug} repetido`);
    seenItems.add(idOf(item));
    const cat = catById.get(String(item.categoryId));
    if (!cat) {
      conflicts.push(`item ${slug} aponta para categoria fora do arquivo`);
    } else {
      if (cat.key !== item.categoryKey) {
        conflicts.push(`item ${slug}: categoryKey não bate com a categoria`);
      }
      if (cat.kind !== item.kind) {
        conflicts.push(
          `item ${slug}: kind ${item.kind} difere da categoria (${cat.kind})`
        );
      }
    }
  }
  // Nothing is looked up in the database for a file that is already refused.
  if (conflicts.length > 0) {
    return { file, categories: back.categories, items: back.items, conflicts };
  }

  const taken = async (
    col: mongo.Collection<mongo.Document>,
    query: Doc,
    label: string
  ) => {
    if ((await col.countDocuments(query, { limit: 1 })) > 0) {
      conflicts.push(label);
    }
  };
  for (const cat of back.categories) {
    await taken(
      c.categories,
      { _id: cat._id },
      `categoria _id ${idOf(cat)} já existe`
    );
    await taken(
      c.categories,
      { key: cat.key },
      `categoria key ${cat.key} já existe`
    );
    await taken(
      c.categories,
      { 'source.key': (cat.source as Doc).key },
      `categoria source.key ${(cat.source as Doc).key} já existe`
    );
  }
  for (const item of back.items) {
    await taken(c.items, { _id: item._id }, `item _id ${idOf(item)} já existe`);
    await taken(
      c.items,
      { slug: item.slug },
      `item slug ${item.slug} já existe`
    );
    await taken(
      c.items,
      { 'source.key': (item.source as Doc).key },
      `item source.key ${(item.source as Doc).key} já existe`
    );
  }
  return { file, categories: back.categories, items: back.items, conflicts };
}

export async function applyRestore(
  c: IWipeCollections,
  plan: IRestorePlan
): Promise<{ transaction: boolean; failures: string[] }> {
  if (plan.conflicts.length > 0) {
    throw new Error(`Restauração recusada: ${plan.conflicts.join('; ')}`);
  }
  const transaction = await inTransaction(c.client, async (session) => {
    if (plan.categories.length > 0) {
      await c.categories.insertMany(plan.categories, { session });
    }
    if (plan.items.length > 0) {
      await c.items.insertMany(plan.items, { session });
    }
  });
  const failures: string[] = [];
  const cats = await c.categories.countDocuments({
    _id: { $in: plan.categories.map((d) => d._id) },
  });
  const items = await c.items.countDocuments({
    _id: { $in: plan.items.map((d) => d._id) },
  });
  if (cats !== plan.categories.length) failures.push(`categorias: ${cats}`);
  if (items !== plan.items.length) failures.push(`itens: ${items}`);
  return { transaction, failures };
}

// ─── Report ────────────────────────────────────────────────────────────────

const fmtStores = (s: Record<string, IStoreCounts>) =>
  Object.keys(s)
    .sort()
    .map((t) => `${t} ${s[t].categories}/${s[t].items}`)
    .join(' · ');

export function formatPlan(plan: IWipePlan): string {
  const lines: string[] = [];
  lines.push(
    `t17 antigo: ${plan.categories.length} categorias, ${plan.items.length} itens (esperado ${plan.expected.categories}/${plan.expected.items})`
  );
  lines.push('', 'Por categoria:');
  for (const k of plan.categoryCounts) lines.push(`  ${k.key}: ${k.items}`);
  lines.push('', 'Itens/categorias curados (a curadoria fica só no backup):');
  if (plan.curated.length === 0) lines.push('  nenhum');
  for (const c of plan.curated) {
    lines.push(`  ${c.slug}: curatedFields ${JSON.stringify(c.curatedFields)}`);
  }
  const copies = plan.sheets.reduce((n, s) => n + s.copies.length, 0);
  lines.push('', `Fichas afetadas: ${plan.sheets.length} (${copies} cópias):`);
  for (const s of plan.sheets) {
    lines.push(
      `  ficha ${s.sheetId}: ${s.copies.map((x) => x.where).join(', ')} · prova ${
        s.proof.ok ? 'ok' : `FALHOU (${s.proof.error})`
      }`
    );
  }
  lines.push(
    '',
    `Referências em outras coleções (esperado 0): ${plan.otherRefs.length}`
  );
  for (const r of plan.otherRefs) {
    lines.push(`  ${r.collection} ${r.docId} (${r.count})`);
  }
  const hist = plan.history.reduce((n, r) => n + r.count, 0);
  lines.push(
    `Histórico intocado em sheetaudits: ${plan.history.length} registro(s), ${hist} citação(ões)`
  );
  lines.push(
    `Imagens do app referenciadas (esperado 0): ${plan.appImages.length}`
  );
  lines.push(
    '',
    `Estado atual (categorias/itens por loja): ${fmtStores(plan.before.stores)}`
  );
  lines.push(
    `Efeitos: ${plan.before.effects.count} · fichas: ${plan.before.sheets}`
  );
  lines.push(
    `Transação: ${plan.supportsTransactions ? 'suportada' : 'NÃO suportada (o --apply exige --allow-no-transaction)'}`
  );
  lines.push(
    '',
    plan.locks.length === 0
      ? 'Travas: nenhuma.'
      : `TRAVAS (o --apply abortaria):\n${plan.locks.map((l) => `  - ${l}`).join('\n')}`
  );
  return lines.join('\n');
}
