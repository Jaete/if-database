import { Types, type AnyBulkWriteOperation, type UpdateQuery } from 'mongoose';
import type { IItemWeapon } from '../db/items/item.d';
import {
  CSV_MAX_BYTES,
  csvNameIndex,
  decodeCsvBytes,
  detectSingleShape,
  guessCategoryColumn,
  matchCategoryValue,
  matchHeadersToDefs,
  parseCsv,
  type ICsvCategory,
} from '../lib/itemCsv';
import {
  MAX_COLUMNS,
  cleanColumnDefs,
  columnDefsOf,
  generateColumnId,
  norm,
  roleOfHeader,
  type CellValue,
  type ColumnRole,
  type IColumnDef,
} from '../lib/itemColumns';
import { inferColumnDefs, type IInferCell } from '../lib/itemColumnInfer';
import { EMPTY_CELL } from '../lib/itemCellParse';
import { FIELD_LABELS, describeValue } from '../lib/itemFormat';
import {
  BUILTIN_SHOP_VIEWS,
  RESERVED_SHOP,
  formatCell,
  shopIdOf,
  type IShopView,
} from '../lib/itemCatalog';
import {
  columnsReportOf,
  emptyDiff,
  type IPlannedColumns,
} from '../lib/itemImportColumns';
import {
  FIELD_OF_ROLE,
  readItemRow,
  slugify,
  starAbilitiesOf,
  type Field,
  type IItemCategory,
  type IItemWarning,
  type ItemKind,
} from './itemTopic.service';
import {
  defaultModels,
  defaultSlots,
  itemFieldsOf,
  previewCells,
  type IImportChange,
  type IItemModels,
  type ISheetImpact,
} from './itemImport.service';
import { curatedFields } from './itemCuration';
import { stableStringify } from './itemImportFingerprint';
import { createHash } from 'node:crypto';
import type { mongo } from 'mongoose';
import {
  findPreview,
  storePreview,
  withImportLock,
  type IImportCache,
} from './itemImportCache';

/**
 * Importação de itens por planilha CSV. Dois modos: `single` (a tabela toda é
 * UM item, numa categoria que a staff escolhe) e `many` (cada linha é um item;
 * a coluna de categoria decide o destino, criando a categoria se não existir).
 *
 * O item entra como do app (`source.source = 'app'`, tópico `csv`): visível na
 * hora, e a reimportação do fórum não o toca. Item que já existe (mesmo nome,
 * sem caixa nem acento, na categoria) é atualizado ou pulado; célula vazia
 * nunca apaga o que o item já tem, e o que a planilha grava num item do fórum
 * conta como edição da staff (`curatedFields`), protegida da reimportação.
 *
 * `buildCsvPlan` é puro (recebe a foto do banco); `planCsvImport` lê o banco e
 * `writeCsvPlan` grava.
 */

export const CSV_TOPIC = 'csv';
const MAX_CATEGORY_NAME = 80;
const MAX_ITEM_NAME = 200;

// ─── Erros ─────────────────────────────────────────────────────────────────

export type CsvImportReason =
  | 'too-large'
  | 'too-many-rows'
  | 'too-many-columns'
  | 'cell-too-long'
  | 'header-too-long'
  | 'empty'
  | 'no-name-column'
  | 'ambiguous-single'
  | 'invalid-csv'
  | 'bad-input'
  | 'shop-required'
  | 'no-category-column'
  | 'unknown-category'
  | 'category-off-shop'
  | 'bad-column-map'
  | 'bad-columns'
  | 'pending-categories';

export class CsvImportError extends Error {
  constructor(
    public reason: CsvImportReason,
    message: string,
    public status: number = reason === 'too-large' ? 413 : 400,
    /** Dados para a tela se corrigir (ex.: os cabeçalhos a escolher). */
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

// ─── Entrada ───────────────────────────────────────────────────────────────

/** O que a staff decidiu para um valor de categoria da planilha. */
export interface ICategoryResolution {
  value: string;
  /** Usa esta categoria existente (chave). */
  key?: string;
  /** Cria uma categoria nova com este nome. */
  create?: boolean;
  /** Pula as linhas com este valor. */
  skip?: boolean;
  /** Com `create`: a seção da categoria nova (senão vale `newCategoryShop`). */
  shop?: string;
}

/** Metadados opcionais para uma categoria nova (usados pelo import de BBCode). */
export interface ICategoryMeta {
  banner?: string | null;
  description?: string;
  notes?: string[];
}

export interface ICsvImportInput {
  /** Texto já decodificado. */
  csv: string;
  mode: 'single' | 'many';
  existing: 'update' | 'skip';
  /** `single`: o destino. `many`: destino das linhas sem categoria. */
  categoryKey?: string;
  /** Cabeçalho (ou índice) da coluna de categoria; sem ele, adivinha. */
  categoryColumn?: string | number;
  resolutions?: ICategoryResolution[];
  /** `single`: cabeçalho da planilha → id da coluna da categoria. */
  columnMap?: [string, string][];
  /** `many`: ignora qualquer coluna de categoria e manda todas as linhas ao destino. */
  noCategoryColumn?: boolean;
  /** `many`: cria uma categoria nova com este nome para todas as linhas. */
  newCategoryName?: string;
  /** Seção das categorias novas deste import (nunca `app`; obrigatória ao criar). */
  newCategoryShop?: string;
  /** Metadados aplicados somente ao criar uma categoria nova. */
  categoryMeta?: ICategoryMeta;
  /** Avisos vindos da etapa anterior (ex.: parser de BBCode). */
  extraWarnings?: string[];
  /** Categoria existente: cria colunas que não existem (com aviso). */
  createMissingColumns?: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const bad = (message: string): never => {
  throw new CsvImportError('bad-input', message);
};

const optionalText = (v: unknown, label: string): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') return bad(`${label} inválido.`);
  return v;
};

/** Valida o corpo da rota (ou de um teste) e devolve a entrada tipada. */
export function readCsvImportBody(
  body: Record<string, unknown>
): ICsvImportInput {
  let csv: string;
  if (typeof body.csvBase64 === 'string' && body.csvBase64 !== '') {
    // 4 caracteres de base64 carregam 3 bytes.
    if (body.csvBase64.length > Math.ceil((CSV_MAX_BYTES * 4) / 3) + 8) {
      throw new CsvImportError('too-large', 'O arquivo passa de 1 MB.');
    }
    if (!/^[A-Za-z0-9+/=\s]*$/.test(body.csvBase64)) {
      return bad('O arquivo (base64) está corrompido.');
    }
    const bytes = Buffer.from(body.csvBase64, 'base64');
    if (bytes.length > CSV_MAX_BYTES) {
      throw new CsvImportError('too-large', 'O arquivo passa de 1 MB.');
    }
    csv = decodeCsvBytes(bytes);
  } else if (typeof body.csv === 'string') {
    csv = body.csv;
  } else {
    return bad('Envie o conteúdo do arquivo.');
  }

  if (body.mode !== 'single' && body.mode !== 'many') {
    return bad('Escolha o modo: um item ou vários.');
  }
  if (body.existing !== 'update' && body.existing !== 'skip') {
    return bad(
      'Diga o que fazer com itens que já existem: atualizar ou pular.'
    );
  }
  const input: ICsvImportInput = {
    csv,
    mode: body.mode,
    existing: body.existing,
  };
  const categoryKey = optionalText(body.categoryKey, 'Categoria');
  if (categoryKey) input.categoryKey = categoryKey;
  const newShop = optionalText(body.newCategoryShop, 'Seção');
  if (newShop) input.newCategoryShop = newShop.trim();
  const column = body.categoryColumn;
  if (typeof column === 'number' && Number.isInteger(column) && column >= 0) {
    input.categoryColumn = column;
  } else if (typeof column === 'string' && column.trim()) {
    input.categoryColumn = column.trim();
  } else if (column !== undefined && column !== null && column !== '') {
    return bad('Coluna de categoria inválida.');
  }

  if (body.resolutions !== undefined && body.resolutions !== null) {
    if (!Array.isArray(body.resolutions) || body.resolutions.length > 500) {
      return bad('Resoluções inválidas.');
    }
    input.resolutions = body.resolutions.map((r): ICategoryResolution => {
      if (!isRecord(r) || typeof r.value !== 'string') {
        return bad('Resoluções inválidas.');
      }
      const out: ICategoryResolution = { value: r.value };
      if (typeof r.key === 'string' && r.key) out.key = r.key;
      if (r.create === true) out.create = true;
      if (out.create && typeof r.shop === 'string' && r.shop.trim()) {
        out.shop = r.shop.trim();
      }
      if (r.skip === true) out.skip = true;
      if (!out.key && !out.create && !out.skip) {
        return bad(`Resolução de "${r.value}" sem decisão.`);
      }
      return out;
    });
  }

  // Só pares [[cabeçalho, idDaColuna], ...]: um objeto perderia cabeçalhos
  // repetidos e dependeria da ordem das chaves.
  const map = body.columnMap;
  if (map !== undefined && map !== null) {
    const invalid = () =>
      new CsvImportError('bad-column-map', 'Mapeamento de colunas inválido.');
    if (!Array.isArray(map) || map.length > 60) throw invalid();
    input.columnMap = map.map((p): [string, string] => {
      if (
        !Array.isArray(p) ||
        p.length !== 2 ||
        typeof p[0] !== 'string' ||
        typeof p[1] !== 'string'
      ) {
        throw invalid();
      }
      return [p[0], p[1]];
    });
  }
  if (body.createMissingColumns === true) {
    input.createMissingColumns = true;
  }
  return input;
}

// ─── Slugs ─────────────────────────────────────────────────────────────────

/** Slug de categoria criada pela staff cuja chave `app:<slug>` não está em `takenKeys`. */
export function freeCategorySlug(
  name: string,
  takenKeys: ReadonlySet<string>
): string {
  const base = slugify(name).slice(0, 60) || 'categoria';
  for (let n = 1; n < 10000; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!takenKeys.has(`app:${slug}`)) return slug;
  }
  throw new CsvImportError(
    'bad-input',
    'Já existem categorias demais com esse nome.',
    409
  );
}

/** Slug de item que não está em `takenSlugs`. */
export function freeItemSlug(
  name: string,
  takenSlugs: ReadonlySet<string>
): string {
  const base = slugify(name).slice(0, 80) || 'item';
  for (let n = 1; n < 10000; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!takenSlugs.has(slug)) return slug;
  }
  throw new CsvImportError(
    'bad-input',
    'Já existem itens demais com esse nome.',
    409
  );
}

// ─── Foto do banco ─────────────────────────────────────────────────────────

type Doc = Record<string, unknown>;

interface ISnapCategory extends Doc {
  _id: Types.ObjectId;
  key: string;
  name: string;
  slug: string;
  kind: ItemKind;
  topic: string;
  offShop?: boolean;
}

interface ISnapItem extends Doc {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  categoryKey: string;
  extra?: Record<string, unknown>;
  curatedFields?: string[];
  source?: { source?: string };
}

export interface ICsvSnapshot {
  categories: Doc[];
  items: Doc[];
  /** Full shop list (built-ins + custom). Defaults to built-ins when absent. */
  shops?: IShopView[];
}

export async function loadCsvSnapshot(
  models: IItemModels = defaultModels()
): Promise<ICsvSnapshot> {
  const customShopDocs = models.itemShops
    ? ((await models.itemShops
        .find()
        .sort({ order: 1, name: 1 })
        .lean()) as unknown as Array<{
        key: string;
        name: string;
        label: string;
      }>)
    : [];
  return {
    categories: (await models.categories.find().lean()) as unknown as Doc[],
    items: (await models.items.find().lean()) as unknown as Doc[],
    shops: [
      ...BUILTIN_SHOP_VIEWS,
      ...customShopDocs.map((d): IShopView => ({
        id: d.key,
        name: d.name,
        label: d.label,
        custom: true,
      })),
    ],
  };
}

// ─── Relatório ─────────────────────────────────────────────────────────────

export type CsvRowReason =
  | 'no-category'
  | 'category-skipped'
  | 'category-pending'
  | 'no-name'
  | 'duplicate-name';

export interface ICsvSkippedRow {
  line: number;
  name: string;
  reason: CsvRowReason;
  message: string;
}

export interface ICsvColumnReport {
  header: string;
  /** `matched`: casou com coluna existente; `new`: será criada com a categoria. */
  status: 'matched' | 'new' | 'unmapped' | 'empty';
  columnId: string | null;
  label: string | null;
  role: ColumnRole | null;
  type?: string;
  filled?: number;
  total?: number;
  warnings: string[];
}

export type CsvItemStatus = 'created' | 'updated' | 'unchanged' | 'skipped';

export interface ICsvItemDetail {
  status: CsvItemStatus;
  key: string;
  name: string;
  group: string;
  line: number;
  changes: IImportChange[];
  categoryKey: string;
  /** Valor de cada coluna da categoria, como ficará (mesmo formato do fórum). */
  cells: Record<string, string>;
  warnings: string[];
  /** `skipped`: por que não foi gravado. */
  reason?: 'exists';
}

export interface ICsvCategoryReport {
  key: string;
  name: string;
  isNew: boolean;
  /** Loja onde a categoria aparece (id). */
  shop: string;
  kind: ItemKind;
  created: number;
  updated: number;
  skipped: number;
  unchanged: number;
  columns: ICsvColumnReport[];
  items: ICsvItemDetail[];
}

export interface ICsvPending {
  value: string;
  rows: number;
  kind: 'ambiguous' | 'suggestion' | 'off-shop';
  candidates: { key: string; name: string }[];
  message: string;
}

export interface ICsvImportReport {
  apply: boolean;
  mode: 'single' | 'many';
  delimiter: ';' | ',' | '\t';
  shape?: 'vertical' | 'horizontal';
  existing: 'update' | 'skip';
  headers: string[];
  /** Coluna de categoria usada (`many`); `guessed` se foi adivinhada. */
  categoryColumn: { index: number; header: string; guessed: boolean } | null;
  rows: number;
  categories: ICsvCategoryReport[];
  pending: ICsvPending[];
  skippedRows: ICsvSkippedRow[];
  warnings: string[];
  totals: {
    created: number;
    updated: number;
    unchanged: number;
    skipped: number;
    skippedRows: number;
    newCategories: number;
    /** Linhas cujo nome é o de um item que saiu da loja do fórum (viraram item novo). */
    offShopMatches: number;
  };
  /** Itens existentes cujo que as fichas leem muda (mesmo formato do fórum). */
  sheetImpact: ISheetImpact[];
  /** Sem pendência de categoria: a prévia pode ser aplicada. */
  canApply: boolean;
  changed: boolean;
}

export interface ICsvCategoryUpdate {
  _id: Types.ObjectId;
  set: Doc;
  /** Categoria do fórum: protege `columnDefs` da próxima reimportação. */
  curate?: boolean;
}

export interface ICsvPlan {
  report: ICsvImportReport;
  fingerprint: string;
  categoryDocs: Doc[];
  categoryUpdates?: ICsvCategoryUpdate[];
  itemOps: AnyBulkWriteOperation<Doc>[];
}

// ─── Planejamento ──────────────────────────────────────────────────────────

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const isUrl = (text: string): boolean => /^https?:\/\/\S+$/i.test(text.trim());
const empty = (text: string | undefined): boolean =>
  EMPTY_CELL.test((text ?? '').trim());

const same = (a: unknown, b: unknown): boolean =>
  stableStringify(a ?? null) === stableStringify(b ?? null);

// O que a ficha lê do item (`lib/sheetItems`); espelha `SHEET_FIELDS` do import
// do fórum, que não é exportada (e aquele arquivo não muda aqui).
const SHEET_FIELDS = [
  'slots',
  'twoHanded',
  'properties',
  'weapon',
  'armor',
  'packSize',
  'kind',
  'effects',
];

const KINDS_BY_ROLE: [ColumnRole, ItemKind][] = [
  ['damage', 'weapon'],
  ['ac', 'armor'],
];

/** Tipo da categoria nova, pelos papéis das colunas (sem dano/CA: diversos). */
function kindOfDefs(defs: readonly IColumnDef[]): ItemKind {
  for (const [role, kind] of KINDS_BY_ROLE) {
    if (defs.some((d) => d.role === role)) return kind;
  }
  return 'misc';
}

const isNameHeader = (header: string): boolean =>
  ['nome', 'equipamento', 'item'].includes(norm(header)) ||
  roleOfHeader(header, 'v2') === 'name';

function changeOf(
  field: string,
  label: string,
  before: string,
  after: string
): IImportChange {
  return { field, label, before, after, protected: false };
}

const fieldChange = (
  field: string,
  before: unknown,
  after: unknown
): IImportChange | null => {
  const label = FIELD_LABELS[field];
  if (!label) return null;
  return changeOf(
    field,
    label,
    describeValue(field, before),
    describeValue(field, after)
  );
};

interface IRow {
  /** Linha no arquivo (cabeçalho = 1). */
  line: number;
  cells: string[];
}

type Decision =
  | { kind: 'existing'; category: ISnapCategory }
  | { kind: 'new'; name: string }
  | { kind: 'skip'; reason: CsvRowReason; message: string }
  | { kind: 'pending'; pending: Omit<ICsvPending, 'rows'> };

interface IGroup {
  id: string;
  existing?: ISnapCategory;
  newName?: string;
  /** Seção pedida para a categoria nova (validada ao criar). */
  newShop?: string;
  rows: IRow[];
}

function parseError(message: string): CsvImportError {
  const rules: [RegExp, CsvImportReason][] = [
    [/passa de 1 MB/, 'too-large'],
    [/colunas; o máximo/, 'too-many-columns'],
    [/linhas; o máximo/, 'too-many-rows'],
    [/cabeçalho passa/, 'header-too-long'],
    [/célula passa/, 'cell-too-long'],
    [/vazio/, 'empty'],
  ];
  const hit = rules.find(([re]) => re.test(message));
  return new CsvImportError(hit?.[1] ?? 'invalid-csv', message);
}

/** Ids das colunas casadas por cabeçalho (`columnMap` do usuário vence). */
function matchColumns(
  headers: string[],
  defs: IColumnDef[],
  columnMap: [string, string][] | undefined,
  nameAt: number
): (IColumnDef | null)[] {
  const match = matchHeadersToDefs(headers, defs);
  const byIndex = [...match.byIndex];
  const byId = new Map(defs.map((d) => [d.id, d]));
  for (const [header, id] of columnMap ?? []) {
    const at = headers.findIndex((h) => norm(h) === norm(header));
    if (at === -1) {
      throw new CsvImportError(
        'bad-column-map',
        `O cabeçalho "${header}" não existe na planilha.`
      );
    }
    if (id !== '' && !byId.has(id)) {
      throw new CsvImportError(
        'bad-column-map',
        `A coluna "${id}" não existe na categoria.`
      );
    }
    for (let i = 0; i < byIndex.length; i += 1) {
      if (i !== at && id !== '' && byIndex[i] === id) byIndex[i] = null;
    }
    byIndex[at] = id === '' ? null : id;
  }
  const nameDef = defs.find((d) => d.role === 'name');
  if (nameDef) {
    for (let i = 0; i < byIndex.length; i += 1) {
      if (byIndex[i] === nameDef.id && i !== nameAt) byIndex[i] = null;
    }
    byIndex[nameAt] = nameDef.id;
  }
  return byIndex.map((id) => (id ? (byId.get(id) ?? null) : null));
}

function categoryOf(
  doc: ISnapCategory,
  slots: IItemCategory['slots']
): IItemCategory {
  return {
    name: String(doc.name),
    slug: String(doc.slug),
    topic: CSV_TOPIC,
    kind: doc.kind,
    description: String(doc.description ?? ''),
    properties: (doc.properties as string[] | undefined) ?? [],
    banner: (doc.banner as string | null | undefined) ?? null,
    twoHanded: doc.twoHanded === true,
    ignored: false,
    notes: (doc.notes as string[] | undefined) ?? [],
    headers: (doc.columns as string[] | undefined) ?? [],
    itemCount: 0,
    ...(slots ? { slots } : {}),
  };
}

/**
 * Plano puro: a planilha contra a foto do banco. Nada é gravado aqui; as
 * escritas saem prontas em `categoryDocs` e `itemOps` (ver `writeCsvPlan`).
 */
export function buildCsvPlan(
  input: ICsvImportInput,
  snapshot: ICsvSnapshot,
  options: { apply?: boolean } = {}
): ICsvPlan {
  const shops = snapshot.shops ?? BUILTIN_SHOP_VIEWS;
  if (input.csv.length > CSV_MAX_BYTES) {
    throw new CsvImportError('too-large', 'O arquivo passa de 1 MB.');
  }
  const parsed = parseCsv(input.csv);
  if (parsed.error) throw parseError(parsed.error);
  const warnings: string[] = [
    ...parsed.warnings,
    ...(input.extraWarnings ?? []),
  ];

  const categories = snapshot.categories as ISnapCategory[];
  const catByKey = new Map(categories.map((c) => [c.key, c]));
  const matchable: ICsvCategory[] = categories.map((c) => ({
    key: c.key,
    name: c.name,
    slug: c.slug,
    offShop: c.offShop === true,
  }));

  // ── Planilha → cabeçalhos e linhas ────────────────────────────────────
  let headers: string[];
  let rows: IRow[];
  let shape: 'vertical' | 'horizontal' | undefined;
  let singleTarget: ISnapCategory | undefined;

  if (input.mode === 'single') {
    if (!input.categoryKey) {
      throw new CsvImportError(
        'unknown-category',
        'Escolha a categoria do item.'
      );
    }
    singleTarget = targetCategory(catByKey, input.categoryKey);
    const read = detectSingleShape(parsed.grid, defsOf(singleTarget));
    if ('error' in read) {
      throw new CsvImportError(
        /sem linhas de dados/.test(read.error) ? 'empty' : 'ambiguous-single',
        read.error
      );
    }
    headers = read.headers;
    shape = read.shape;
    rows = [{ line: read.shape === 'vertical' ? 1 : 2, cells: read.row }];
  } else {
    headers = parsed.grid[0];
    rows = parsed.grid
      .slice(1)
      .map((cells, i): IRow => ({ line: i + 2, cells }));
  }

  // ── Coluna de categoria e destino de cada linha ───────────────────────
  let catIdx: number | null = null;
  let guessed = false;
  const groups = new Map<string, IGroup>();
  const skippedRows: ICsvSkippedRow[] = [];
  const pendingByValue = new Map<string, ICsvPending>();

  if (input.mode === 'single') {
    groups.set(singleTarget!.key, {
      id: singleTarget!.key,
      existing: singleTarget,
      rows,
    });
  } else {
    const wanted = input.categoryColumn;
    if (input.noCategoryColumn) {
      catIdx = null;
    } else if (typeof wanted === 'number') {
      if (wanted >= headers.length) {
        throw new CsvImportError(
          'bad-input',
          'A coluna de categoria escolhida não existe.'
        );
      }
      catIdx = wanted;
    } else if (typeof wanted === 'string') {
      const at = headers.findIndex((h) => norm(h) === norm(wanted));
      if (at === -1) {
        throw new CsvImportError(
          'bad-input',
          `Não achei a coluna "${wanted}" na planilha.`
        );
      }
      catIdx = at;
    } else {
      catIdx = guessCategoryColumn(
        headers,
        rows.map((r) => r.cells),
        matchable
      );
      guessed = catIdx !== null;
    }
    const fallback = input.categoryKey
      ? targetCategory(catByKey, input.categoryKey)
      : undefined;
    const directNewName =
      catIdx === null && !fallback && input.newCategoryName
        ? collapse(input.newCategoryName)
        : '';
    if (catIdx === null && !fallback && !directNewName) {
      throw new CsvImportError(
        'no-category-column',
        'Não achei a coluna de categoria. Escolha qual coluna diz a categoria de cada item.',
        400,
        { headers }
      );
    }

    if (directNewName) {
      const id = `new:${norm(directNewName)}`;
      groups.set(id, {
        id,
        newName: directNewName,
        newShop: input.newCategoryShop,
        rows,
      });
    } else if (catIdx === null && fallback) {
      groups.set(fallback.key, {
        id: fallback.key,
        existing: fallback,
        rows,
      });
    } else {
      // Resoluções por valor normalizado (Map: o valor digitado nunca é chave de objeto).
      const resolved = new Map<string, ICategoryResolution>();
      for (const r of input.resolutions ?? []) {
        if (r.key) targetCategory(catByKey, r.key);
        resolved.set(norm(r.value), r);
      }
      const decisions = new Map<string, Decision>();
      const decide = (value: string): Decision => {
        const id = norm(value);
        const cached = decisions.get(id);
        if (cached) return cached;
        const out = decideCategory(
          value,
          resolved.get(id),
          matchable,
          catByKey
        );
        decisions.set(id, out);
        return out;
      };

      for (const row of rows) {
        const value = catIdx === null ? '' : collapse(row.cells[catIdx] ?? '');
        let decision: Decision;
        if (value === '') {
          const blank = resolved.get('');
          if (blank?.key) {
            decision = {
              kind: 'existing',
              category: targetCategory(catByKey, blank.key),
            };
          } else if (blank?.skip) {
            decision = {
              kind: 'skip',
              reason: 'category-skipped',
              message: 'Linha sem categoria, pulada a seu pedido.',
            };
          } else if (fallback) {
            decision = { kind: 'existing', category: fallback };
          } else {
            decision = {
              kind: 'skip',
              reason: 'no-category',
              message: 'A linha não diz a categoria.',
            };
          }
        } else {
          decision = decide(value);
        }

        const nameOf = () =>
          collapse(row.cells[nameIndexOf(headers, catIdx)] ?? '');
        if (decision.kind === 'skip') {
          skippedRows.push({
            line: row.line,
            name: nameOf(),
            reason: decision.reason,
            message: decision.message,
          });
        } else if (decision.kind === 'pending') {
          const id = norm(value);
          const entry = pendingByValue.get(id);
          if (entry) entry.rows += 1;
          else pendingByValue.set(id, { ...decision.pending, rows: 1 });
          skippedRows.push({
            line: row.line,
            name: nameOf(),
            reason: 'category-pending',
            message: `A categoria "${value}" precisa de uma decisão.`,
          });
        } else {
          const id =
            decision.kind === 'existing'
              ? decision.category.key
              : `new:${norm(decision.name)}`;
          const group = groups.get(id) ?? {
            id,
            ...(decision.kind === 'existing'
              ? { existing: decision.category }
              : {
                  newName: decision.name,
                  newShop:
                    resolved.get(norm(value))?.shop ?? input.newCategoryShop,
                }),
            rows: [],
          };
          group.rows.push(row);
          groups.set(id, group);
        }
      }
    }
    const noCategory = skippedRows.filter((s) => s.reason === 'no-category');
    if (noCategory.length) {
      warnings.push(
        `${noCategory.length} ${noCategory.length === 1 ? 'linha sem categoria foi pulada' : 'linhas sem categoria foram puladas'}.`
      );
    }
  }

  // ── Cada categoria destino ────────────────────────────────────────────
  const takenCategoryKeys = new Set(categories.map((c) => c.key));
  const takenSlugs = new Set(
    (snapshot.items as ISnapItem[]).map((i) => String(i.slug))
  );
  const itemsByCategory = new Map<string, Map<string, ISnapItem[]>>();
  // Item que saiu da loja do fórum não é casado por nome: atualizá-lo o
  // gravaria sem que ninguém o visse. A linha vira item novo do app.
  const offShopNames = new Map<string, Set<string>>();
  const sheetImpact: ISheetImpact[] = [];
  let offShopMatches = 0;
  for (const item of snapshot.items as ISnapItem[]) {
    if (item.offShop === true) {
      const names = offShopNames.get(item.categoryKey) ?? new Set<string>();
      names.add(norm(String(item.name)));
      offShopNames.set(item.categoryKey, names);
      continue;
    }
    const byName =
      itemsByCategory.get(item.categoryKey) ?? new Map<string, ISnapItem[]>();
    const key = norm(String(item.name));
    byName.set(key, [...(byName.get(key) ?? []), item]);
    itemsByCategory.set(item.categoryKey, byName);
  }

  const categoryDocs: Doc[] = [];
  const categoryUpdates: ICsvCategoryUpdate[] = [];
  const itemOps: AnyBulkWriteOperation<Doc>[] = [];
  const categoryReports: ICsvCategoryReport[] = [];

  for (const group of groups.values()) {
    // A coluna de categoria não é uma célula do item.
    const keep = headers.flatMap((_, i) => (i === catIdx ? [] : [i]));
    let cols = keep;
    let isNew = false;
    let defs: IColumnDef[];
    let plan: IPlannedColumns;
    let columnReports: ICsvColumnReport[];
    let docForRead: ISnapCategory;
    let categoryId: Types.ObjectId;
    let nameAt: number;
    let newCategoryDoc: Doc | null = null;

    const dataRows = (indexes: number[]) =>
      group.rows.map((r) => indexes.map((i) => r.cells[i] ?? ''));

    if (group.existing) {
      docForRead = group.existing;
      categoryId = group.existing._id;
      defs = defsOf(group.existing);
      const h = cols.map((i) => headers[i]);
      const at = csvNameIndex(h);
      nameAt = at;
      const nameDef = defs.find((d) => d.role === 'name');
      const mapped = (input.columnMap ?? []).find(
        ([, id]) => !!nameDef && id === nameDef.id
      );
      if (mapped) {
        nameAt = h.findIndex((x) => norm(x) === norm(mapped[0]));
      } else if (!isNameHeader(h[at] ?? '')) {
        throw noNameColumn();
      }
      const byIndex = matchColumns(h, defs, input.columnMap, nameAt);
      const createdDefs = new Map<number, IColumnDef>();
      const createdInfo = new Map<
        number,
        { type?: string; filled?: number; total?: number; warnings: string[] }
      >();

      if (input.createMissingColumns) {
        const missingCols = h.flatMap((header, i) => {
          if (i === nameAt || byIndex[i]) return [];
          const hasData = group.rows.some((r) => !empty(r.cells[cols[i]]));
          return hasData ? [{ i, header, col: cols[i] }] : [];
        });

        if (missingCols.length > 0) {
          const inferHeaders = missingCols.map((m) => m.header);
          const inferRows: IInferCell[][] = group.rows.map((r) =>
            missingCols.map(({ header, col }) => {
              const text = r.cells[col] ?? '';
              return isUrl(text) && roleOfHeader(header, 'v2') === 'image'
                ? { text: '', img: text.trim() }
                : { text };
            })
          );
          const inferred = inferColumnDefs(inferHeaders, inferRows, {
            scope: 'v2',
          });
          const takenIds = new Set(defs.map((d) => d.id));
          const takenRoles = new Set(
            defs.flatMap((d) => (d.role ? [d.role] : []))
          );
          const mergedDefs: IColumnDef[] = [...defs];
          const categoryName = String(group.existing.name);

          missingCols.forEach((m, at) => {
            if (mergedDefs.length >= MAX_COLUMNS) {
              warnings.push(
                `A coluna "${m.header}" não pôde ser criada em "${categoryName}": limite de ${MAX_COLUMNS} colunas atingido.`
              );
              return;
            }
            const candidate = inferred.defs[at];
            const rep = inferred.report[at];
            if (!candidate) return;
            const role =
              candidate.role && !takenRoles.has(candidate.role)
                ? candidate.role
                : null;
            if (role) takenRoles.add(role);
            const id = generateColumnId(candidate.label, takenIds);
            takenIds.add(id);
            const nextDef: IColumnDef = { ...candidate, id, role };
            mergedDefs.push(nextDef);
            byIndex[m.i] = nextDef;
            createdDefs.set(m.i, nextDef);
            const msg = `A coluna "${nextDef.label}" não existe em "${categoryName}" e será criada.`;
            warnings.push(msg);
            createdInfo.set(m.i, {
              type: nextDef.type,
              filled: rep?.coverage.filled,
              total: rep?.coverage.total,
              warnings: [msg, ...(rep?.warnings ?? [])],
            });
          });

          if (createdDefs.size > 0) {
            const checked = cleanColumnDefs(mergedDefs);
            if (checked.ok) {
              defs = checked.defs;
              const byId = new Map(defs.map((d) => [d.id, d]));
              createdDefs.forEach((d, idx) => {
                byIndex[idx] = byId.get(d.id) ?? d;
              });
              const labels = defs.map((d) => d.label);
              docForRead = {
                ...group.existing,
                columnDefs: defs,
                columns: labels,
              };
              const isForum =
                (group.existing.source as { source?: string } | undefined)
                  ?.source === 'forum';
              categoryUpdates.push({
                _id: categoryId,
                set: { columnDefs: defs, columns: labels },
                ...(isForum ? { curate: true } : {}),
              });
            } else {
              // Se a validação falhar, desfaz as adições e mantém as colunas existentes.
              createdDefs.forEach((_, idx) => {
                byIndex[idx] = null;
              });
              createdDefs.clear();
              createdInfo.clear();
              warnings.push(
                `Não foi possível criar colunas novas em "${categoryName}": ${checked.errors.join(' ')}`
              );
            }
          }
        }
      }

      plan = {
        key: group.existing.key,
        topic: CSV_TOPIC,
        name: String(group.existing.name),
        itemCount: group.rows.length,
        headers: h,
        defs,
        inferred: defs,
        report: [],
        byIndex,
        warnings: [],
        action: createdDefs.size > 0 ? 'write' : 'kept',
        diff: emptyDiff(),
      };
      columnReports = h.map((header, i): ICsvColumnReport => {
        const def = byIndex[i];
        const info = createdInfo.get(i);
        if (def && info) {
          return {
            header,
            status: 'new',
            columnId: def.id,
            label: def.label,
            role: def.role,
            ...(info.type ? { type: info.type } : {}),
            ...(info.filled !== undefined ? { filled: info.filled } : {}),
            ...(info.total !== undefined ? { total: info.total } : {}),
            warnings: info.warnings,
          };
        }
        return {
          header,
          status: def ? 'matched' : 'unmapped',
          columnId: def?.id ?? null,
          label: def?.label ?? null,
          role: def?.role ?? null,
          warnings: [],
        };
      });
    } else {
      isNew = true;
      // Colunas vazias nesta categoria não são criadas (menos a do nome).
      const h0 = cols.map((i) => headers[i]);
      const at0 = csvNameIndex(h0);
      if (!isNameHeader(h0[at0] ?? '')) throw noNameColumn();
      const nameCol = cols[at0];
      if (group.rows.every((r) => !collapse(r.cells[nameCol] ?? ''))) {
        // Sem nenhuma linha com nome, a categoria nova ficaria vazia: não nasce.
        for (const row of group.rows) {
          skippedRows.push({
            line: row.line,
            name: '',
            reason: 'no-name',
            message: 'A linha não tem nome.',
          });
        }
        continue;
      }
      const shop = validNewShop(group.newShop, shops);
      const filled = (i: number) => group.rows.some((r) => !empty(r.cells[i]));
      const dropped = cols.filter((i) => i !== nameCol && !filled(i));
      cols = cols.filter((i) => !dropped.includes(i));
      const h = cols.map((i) => headers[i]);
      nameAt = cols.indexOf(nameCol);
      const inferRows: IInferCell[][] = dataRows(cols).map((cells) =>
        // Na coluna "Imagem", o endereço é a imagem da linha (como no fórum).
        cells.map((text, at) =>
          isUrl(text) && roleOfHeader(h[at], 'v2') === 'image'
            ? { text: '', img: text.trim() }
            : { text }
        )
      );
      const inferred = inferColumnDefs(h, inferRows, { scope: 'v2', nameAt });
      const checked = cleanColumnDefs(inferred.defs);
      if (!checked.ok) {
        throw new CsvImportError(
          'bad-columns',
          `Não foi possível criar as colunas da categoria "${group.newName}": ${checked.errors.join(' ')}`
        );
      }
      defs = checked.defs;
      const byId = new Map(defs.map((d) => [d.id, d]));
      const byIndex = inferred.report.map((r) =>
        r.id ? (byId.get(r.id) ?? null) : null
      );
      const name = collapse(group.newName ?? '').slice(0, MAX_CATEGORY_NAME);
      if ((group.newName ?? '').length > MAX_CATEGORY_NAME) {
        warnings.push(
          `O nome da categoria "${name}…" passou de ${MAX_CATEGORY_NAME} caracteres e foi cortado.`
        );
      }
      const slug = freeCategorySlug(name, takenCategoryKeys);
      const key = `app:${slug}`;
      takenCategoryKeys.add(key);
      const kind = kindOfDefs(defs);
      categoryId = new Types.ObjectId();
      newCategoryDoc = {
        _id: categoryId,
        name,
        slug,
        key,
        topic: 'app',
        kind,
        banner: input.categoryMeta?.banner ?? null,
        description: input.categoryMeta?.description ?? '',
        properties: [],
        defaultSlots: defaultSlots(kind, false),
        twoHanded: false,
        columns: defs.map((d) => d.label),
        columnDefs: defs,
        shop,
        notes: input.categoryMeta?.notes ?? [],
        source: { source: 'app', topic: 'app', post: null, key },
        curatedFields: [],
        offShop: false,
      };
      docForRead = newCategoryDoc as ISnapCategory;
      plan = {
        key,
        topic: CSV_TOPIC,
        name,
        itemCount: group.rows.length,
        headers: h,
        defs,
        inferred: defs,
        report: inferred.report,
        byIndex,
        warnings: [],
        action: 'create',
        diff: emptyDiff(),
      };
      const created = columnsReportOf(plan).columns;
      columnReports = [
        ...h.map((header, i): ICsvColumnReport => {
          const def = byIndex[i];
          const info = def ? created.find((c) => c.id === def.id) : undefined;
          return {
            header,
            status: def ? 'new' : 'unmapped',
            columnId: def?.id ?? null,
            label: def?.label ?? null,
            role: def?.role ?? null,
            ...(info ? { type: info.type } : {}),
            ...(info ? { filled: info.filled, total: info.total } : {}),
            warnings: info?.warnings ?? inferred.report[i]?.warnings ?? [],
          };
        }),
        ...dropped.map((i): ICsvColumnReport => ({
          header: headers[i],
          status: 'empty',
          columnId: null,
          label: null,
          role: null,
          warnings: [],
        })),
      ];
    }

    const categoryKey = String(docForRead.key);
    const categoryName = String(docForRead.name);
    const h = plan.headers;
    const table = dataRows(cols);
    const fields: Field[] = h.map((_, i) => {
      if (i === nameAt) return 'name';
      const def = plan.byIndex[i];
      if (!def || !def.role || def.role === 'name') return { extra: `col${i}` };
      return FIELD_OF_ROLE[def.role];
    });
    const imageAt = plan.byIndex.findIndex((d) => d?.role === 'image');
    const category = categoryOf(
      docForRead,
      Array.isArray(docForRead.defaultSlots)
        ? (docForRead.defaultSlots as IItemCategory['slots'])
        : undefined
    );
    const starAbilities = starAbilitiesOf(category.description);

    // Nome repetido na planilha: vale a última linha.
    const lastByName = new Map<string, number>();
    group.rows.forEach((row, at) => {
      const name = collapse(table[at][nameAt] ?? '');
      if (name) lastByName.set(norm(name), at);
    });

    const report: ICsvCategoryReport = {
      key: categoryKey,
      name: categoryName,
      isNew,
      shop: isNew
        ? String(docForRead.shop)
        : shopIdOf(docForRead as { topic: string }, shops),
      kind: docForRead.kind,
      created: 0,
      updated: 0,
      skipped: 0,
      unchanged: 0,
      columns: columnReports,
      items: [],
    };
    const existingByName = itemsByCategory.get(categoryKey);

    for (const [at, row] of group.rows.entries()) {
      const cells = table[at];
      const name = collapse(cells[nameAt] ?? '');
      if (!name) {
        skippedRows.push({
          line: row.line,
          name: '',
          reason: 'no-name',
          message: 'A linha não tem nome.',
        });
        continue;
      }
      if (lastByName.get(norm(name)) !== at) {
        const msg = `"${name}" aparece mais de uma vez em ${categoryName}; vale a última linha.`;
        warnings.push(msg);
        skippedRows.push({
          line: row.line,
          name,
          reason: 'duplicate-name',
          message: msg,
        });
        continue;
      }
      if (name.length > MAX_ITEM_NAME) {
        warnings.push(
          `Linha ${row.line}: o nome passou de ${MAX_ITEM_NAME} caracteres e foi cortado.`
        );
      }
      const itemName = name.slice(0, MAX_ITEM_NAME);
      const images =
        imageAt !== -1 && isUrl(cells[imageAt] ?? '')
          ? [(cells[imageAt] ?? '').trim()]
          : [];
      const read = readItemRow({
        fields,
        headers: h,
        cells,
        images,
        category,
        topic: CSV_TOPIC,
        starAbilities,
        rankByRow: false,
        position: at + 1,
        scope: 'v2',
        name: itemName,
      });
      read.item.source = 'app';
      read.item.category = categoryName;
      read.item.categorySlug = String(docForRead.slug);
      const rowWarnings: IItemWarning[] = read.warnings;

      const found = existingByName?.get(norm(itemName));
      if (found && found.length > 1) {
        warnings.push(
          `Há mais de um item chamado "${itemName}" em ${categoryName}; foi usado o primeiro.`
        );
      }
      const current = found?.[0];
      if (!current && offShopNames.get(categoryKey)?.has(norm(itemName))) {
        offShopMatches += 1;
        warnings.push(
          `"${itemName}" é o nome de um item que saiu da loja do fórum em ${categoryName}; a planilha criou um item novo do app em vez de atualizar o antigo.`
        );
      }

      if (current && input.existing === 'skip') {
        report.skipped += 1;
        report.items.push({
          status: 'skipped',
          key: String(current.source && (current.source as Doc).key),
          name: String(current.name),
          group: categoryName,
          line: row.line,
          changes: [],
          categoryKey,
          cells: {},
          warnings: [],
          reason: 'exists',
        });
        continue;
      }

      const slug = current
        ? String(current.slug)
        : freeItemSlug(itemName, takenSlugs);
      const fieldsOf = itemFieldsOf(
        read.item,
        category,
        categoryId,
        plan,
        `app:${slug}`,
        rowWarnings
      );
      const managed = fieldsOf.managed;
      const itemWarnings = (managed.warnings as { message: string }[]).map(
        (w) => w.message
      );
      for (const w of itemWarnings) warnings.push(w);

      if (!current) {
        takenSlugs.add(slug);
        const key = `app:${slug}`;
        const doc: Doc = {
          _id: new Types.ObjectId(),
          ...fieldsOf.initial,
          ...managed,
          slug,
          categoryId,
          categoryKey,
          categoryName,
          shop: shopIdOf(
            docForRead as { topic: string; shop?: string | null },
            shops
          ),
          source: { source: 'app', topic: CSV_TOPIC, post: null, key },
          curatedFields: [],
          offShop: false,
        };
        itemOps.push({ insertOne: { document: doc } });
        report.created += 1;
        report.items.push({
          status: 'created',
          key,
          name: itemName,
          group: categoryName,
          line: row.line,
          changes: Object.entries(doc)
            .map(([field, value]) => fieldChange(field, null, value))
            .filter((c): c is IImportChange => c !== null && c.after !== '—'),
          categoryKey,
          cells: previewCells(
            plan,
            doc,
            (doc.extra ?? {}) as Record<string, CellValue>
          ),
          warnings: itemWarnings,
        });
        continue;
      }

      // ── Item que já existe: só o que a planilha preencheu ────────────
      const update = updateOf(current, {
        managed,
        built: fieldsOf.built?.extra ?? {},
        item: read.item,
        plan,
        cells,
        nameAt,
        images,
      });
      const key = String((current.source as Doc | undefined)?.key ?? slug);
      if (!update.changes.length) {
        report.unchanged += 1;
        report.items.push({
          status: 'unchanged',
          key,
          name: String(current.name),
          group: categoryName,
          line: row.line,
          changes: [],
          categoryKey,
          cells: previewCells(
            plan,
            { ...current, ...update.next },
            update.extra
          ),
          warnings: itemWarnings,
        });
        continue;
      }
      const curated =
        (current.source as { source?: string } | undefined)?.source === 'forum'
          ? curatedFields(
              update.next,
              update.extraFields.map((f) => `extra.${f}`)
            )
          : [];
      itemOps.push({
        updateOne: {
          filter: { _id: current._id },
          update: {
            $set: update.set,
            ...(curated.length
              ? { $addToSet: { curatedFields: { $each: curated } } }
              : {}),
          } as UpdateQuery<Doc>,
        },
      });
      const touched = Object.keys(update.set).filter((f) =>
        SHEET_FIELDS.includes(f)
      );
      if (touched.length) {
        sheetImpact.push({
          key,
          name: String(current.name),
          group: categoryName,
          fields: touched,
        });
      }
      report.updated += 1;
      report.items.push({
        status: 'updated',
        key,
        name: String(current.name),
        group: categoryName,
        line: row.line,
        changes: update.changes,
        categoryKey,
        cells: previewCells(plan, { ...current, ...update.next }, update.extra),
        warnings: itemWarnings,
      });
    }

    if (newCategoryDoc) categoryDocs.push(newCategoryDoc);
    categoryReports.push(report);
  }

  const pending = [...pendingByValue.values()];
  const totals = {
    created: sum(categoryReports, 'created'),
    updated: sum(categoryReports, 'updated'),
    unchanged: sum(categoryReports, 'unchanged'),
    skipped: sum(categoryReports, 'skipped'),
    skippedRows: skippedRows.length,
    newCategories: categoryDocs.length,
    offShopMatches,
  };
  const report: ICsvImportReport = {
    apply: options.apply ?? false,
    mode: input.mode,
    delimiter: parsed.delimiter,
    ...(shape ? { shape } : {}),
    existing: input.existing,
    headers,
    categoryColumn:
      catIdx === null
        ? null
        : { index: catIdx, header: headers[catIdx], guessed },
    rows: rows.length,
    categories: categoryReports,
    pending,
    skippedRows,
    warnings: [...new Set(warnings)],
    totals,
    sheetImpact,
    canApply: pending.length === 0,
    changed:
      totals.created + totals.updated + totals.newCategories > 0 ||
      categoryUpdates.length > 0,
  };
  const baseHash = fingerprintOfCsv(report);
  const fingerprint = input.categoryMeta
    ? createHash('sha1')
        .update(stableStringify({ baseHash, categoryMeta: input.categoryMeta }))
        .digest('hex')
    : baseHash;
  return {
    report,
    fingerprint,
    categoryDocs,
    categoryUpdates,
    itemOps,
  };
}

const sum = (
  reports: ICsvCategoryReport[],
  field: 'created' | 'updated' | 'unchanged' | 'skipped'
): number => reports.reduce((n, r) => n + r[field], 0);

const defsOf = (doc: ISnapCategory): IColumnDef[] =>
  columnDefsOf({ columns: doc.columns, columnDefs: doc.columnDefs });

const noNameColumn = () =>
  new CsvImportError(
    'no-name-column',
    'Não achei a coluna do nome. Chame a coluna de "Nome" (ou "Equipamento", "Item").'
  );

function nameIndexOf(headers: string[], catIdx: number | null): number {
  const keep = headers.flatMap((_, i) => (i === catIdx ? [] : [i]));
  return keep[csvNameIndex(keep.map((i) => headers[i]))] ?? 0;
}

function targetCategory(
  byKey: Map<string, ISnapCategory>,
  key: string
): ISnapCategory {
  const found = byKey.get(key);
  if (!found) {
    throw new CsvImportError(
      'unknown-category',
      'A categoria escolhida não existe.'
    );
  }
  if (found.offShop === true) {
    throw new CsvImportError(
      'category-off-shop',
      `A categoria "${found.name}" saiu da loja; escolha outra.`
    );
  }
  return found;
}

/** A seção escolhida para uma categoria nova: existente e nunca a reservada. */
function validNewShop(
  shop: string | undefined,
  shops: readonly IShopView[]
): string {
  if (!shop || shop === RESERVED_SHOP || !shops.some((s) => s.id === shop)) {
    throw new CsvImportError(
      'shop-required',
      'Escolha a seção da categoria nova.'
    );
  }
  return shop;
}

function decideCategory(
  value: string,
  resolution: ICategoryResolution | undefined,
  matchable: ICsvCategory[],
  byKey: Map<string, ISnapCategory>
): Decision {
  if (resolution?.key) {
    return {
      kind: 'existing',
      category: targetCategory(byKey, resolution.key),
    };
  }
  if (resolution?.create) return { kind: 'new', name: value };
  if (resolution?.skip) {
    return {
      kind: 'skip',
      reason: 'category-skipped',
      message: `Categoria "${value}" pulada a seu pedido.`,
    };
  }
  const match = matchCategoryValue(value, matchable);
  const named = (cs: ICsvCategory[]) =>
    cs.map((c) => ({ key: c.key, name: c.name }));
  switch (match.kind) {
    case 'exact':
      return {
        kind: 'existing',
        category: targetCategory(byKey, match.category.key),
      };
    case 'suggestion':
      return {
        kind: 'pending',
        pending: {
          value,
          kind: 'suggestion',
          candidates: named([match.category]),
          message: `"${value}" lembra a categoria "${match.category.name}". Use ela ou crie uma nova.`,
        },
      };
    case 'ambiguous':
      return {
        kind: 'pending',
        pending: {
          value,
          kind: 'ambiguous',
          candidates: named(match.candidates),
          message: `"${value}" pode ser mais de uma categoria. Escolha uma ou crie uma nova.`,
        },
      };
    default:
      if (match.reason) {
        return {
          kind: 'pending',
          pending: {
            value,
            kind: 'off-shop',
            candidates: [],
            message: match.reason,
          },
        };
      }
      return { kind: 'new', name: value };
  }
}

interface IUpdateInput {
  managed: Doc;
  built: Record<string, CellValue>;
  item: { range?: string | null; packSize?: number | null };
  plan: IPlannedColumns;
  cells: string[];
  nameAt: number;
  images: string[];
}

/**
 * O que a planilha muda num item que já existe: só os campos cujas colunas
 * vieram preenchidas; célula vazia (ou "-") nunca apaga o valor atual.
 */
function updateOf(
  current: ISnapItem,
  input: IUpdateInput
): {
  set: Doc;
  next: Doc;
  extra: Record<string, CellValue>;
  extraFields: string[];
  changes: IImportChange[];
} {
  const { managed, plan, cells, nameAt, images } = input;
  const filled = new Set<ColumnRole>();
  plan.byIndex.forEach((def, i) => {
    if (!def || !def.role || i === nameAt) return;
    if (def.role === 'image' ? images.length > 0 : !empty(cells[i])) {
      filled.add(def.role);
    }
  });

  const next: Doc = {};
  if (filled.has('tier') && managed.tier !== null) {
    next.tier = managed.tier;
    next.tierRaw = managed.tierRaw;
  }
  if (filled.has('price') && managed.price !== null) next.price = managed.price;
  if (filled.has('availability') && managed.availability !== null) {
    next.availability = managed.availability;
  }
  const weaponNow = managed.weapon as IItemWeapon | null;
  if (filled.has('damage') && weaponNow) {
    const base = (current.weapon as IItemWeapon | null) ?? {
      range: null,
      extraRange: null,
      shots: null,
      reload: null,
    };
    const {
      twoHand: _twoHandDrop,
      modes: _modesDrop,
      modesKind: _modesKindDrop,
      ...rest
    } = base as IItemWeapon;
    void _twoHandDrop;
    void _modesDrop;
    void _modesKindDrop;
    next.weapon = {
      ...rest,
      damage: weaponNow.damage,
      ...(weaponNow.twoHand ? { twoHand: weaponNow.twoHand } : {}),
      ...(weaponNow.modes
        ? { modes: weaponNow.modes, modesKind: weaponNow.modesKind }
        : {}),
    };
    if (managed.enhancementBonus !== null) {
      next.enhancementBonus = managed.enhancementBonus;
    }
  }
  if (filled.has('range') && input.item.range) {
    const w = (next.weapon ?? current.weapon) as IItemWeapon | null;
    if (w?.damage) next.weapon = { ...w, range: input.item.range };
  }
  if (filled.has('ac') && managed.armor !== null) {
    next.armor = managed.armor;
    if (managed.enhancementBonus !== null) {
      next.enhancementBonus = managed.enhancementBonus;
    }
  }
  if (filled.has('properties')) {
    next.properties = managed.properties;
    next.twoHanded = managed.twoHanded;
    next.slots = managed.slots;
  }
  if (filled.has('packSize') && input.item.packSize != null) {
    next.packSize = input.item.packSize;
  }
  if (
    (filled.has('description') || filled.has('contents')) &&
    managed.description !== null
  ) {
    next.description = managed.description;
  }
  if (filled.has('target') && managed.target !== null) {
    next.target = managed.target;
  }
  if (filled.has('effects')) {
    next.effectText = managed.effectText;
    next.effects = managed.effects;
  }
  if (filled.has('image') && images[0]) next.icon = images[0];

  // Só muda o que difere do gravado.
  for (const field of Object.keys(next)) {
    if (same(current[field], next[field])) delete next[field];
  }
  const changes: IImportChange[] = [];
  for (const field of Object.keys(next)) {
    const change = fieldChange(field, current[field], next[field]);
    if (change) changes.push(change);
  }

  // Células próprias: cada uma é curada pelo id da coluna.
  const defById = new Map(plan.defs.map((d) => [d.id, d]));
  const currentExtra = (current.extra ?? {}) as Record<string, CellValue>;
  const extra: Record<string, CellValue> = { ...currentExtra };
  const extraFields: string[] = [];
  for (const [id, value] of Object.entries(input.built)) {
    if (same(currentExtra[id], value)) continue;
    extra[id] = value;
    extraFields.push(id);
    const def = defById.get(id);
    changes.push(
      changeOf(
        `extra.${id}`,
        def?.label ?? id,
        formatCell(def, currentExtra[id]) ?? '—',
        formatCell(def, value) ?? '—'
      )
    );
  }
  const set: Doc = { ...next };
  if (extraFields.length) set.extra = extra;
  // `next` carrega só campos de topo; o `extra` curado é por célula.
  return { set, next, extra, extraFields, changes };
}

export function fingerprintOfCsv(report: ICsvImportReport): string {
  const plan = {
    categories: report.categories.map((c) => ({
      key: c.key,
      isNew: c.isNew,
      shop: c.shop,
      columns: c.columns.map((x) => [x.header, x.status, x.columnId]),
      items: c.items.map((i) => ({
        status: i.status,
        key: i.key,
        changes: i.changes,
        cells: i.cells,
      })),
    })),
    pending: report.pending.map((p) => p.value),
    skipped: report.skippedRows.map((s) => [s.line, s.reason]),
  };
  return createHash('sha1').update(stableStringify(plan)).digest('hex');
}

// ─── Banco ─────────────────────────────────────────────────────────────────

/** Lê o banco e planeja; não grava. */
export async function planCsvImport(
  input: ICsvImportInput,
  models: IItemModels = defaultModels(),
  options: { apply?: boolean } = {}
): Promise<ICsvPlan> {
  return buildCsvPlan(input, await loadCsvSnapshot(models), options);
}

/** O cliente do Mongo atrás dos modelos (modelos falsos de teste não têm). */
const clientOf = (models: IItemModels): mongo.MongoClient | null => {
  const conn = models.items.db as
    { getClient?: () => mongo.MongoClient } | undefined;
  return conn?.getClient?.() ?? null;
};

/** Transações só existem em replica set ou cluster; no mongod solto, não. */
async function supportsTransactions(client: mongo.MongoClient) {
  const hello = await client.db('admin').command({ hello: 1 });
  return Boolean(hello.setName) || hello.msg === 'isdbgrid';
}

/**
 * Grava o plano: categorias novas primeiro, depois os itens. Numa transação
 * quando o cluster suporta, para uma falha nos itens (ex.: slug repetido numa
 * corrida) não deixar categoria nova para trás; sem transação, os dois lotes
 * seguem separados (a categoria órfã é inofensiva e a prévia seguinte a reusa).
 */
export async function writeCsvPlan(
  plan: ICsvPlan,
  models: IItemModels = defaultModels()
): Promise<void> {
  if (plan.report.pending.length) {
    throw new CsvImportError(
      'pending-categories',
      'Há categorias da planilha sem decisão.'
    );
  }
  const write = async (session?: mongo.ClientSession) => {
    if (plan.categoryDocs.length) {
      await models.categories.bulkWrite(
        plan.categoryDocs.map((document) => ({ insertOne: { document } })),
        { ordered: true, session }
      );
    }
    if (plan.categoryUpdates?.length) {
      await models.categories.bulkWrite(
        plan.categoryUpdates.map((u) => ({
          updateOne: {
            filter: { _id: u._id },
            update: {
              $set: u.set,
              ...(u.curate
                ? { $addToSet: { curatedFields: 'columnDefs' } }
                : {}),
            } as UpdateQuery<Doc>,
          },
        })),
        { ordered: true, session }
      );
    }
    if (plan.itemOps.length) {
      await models.items.bulkWrite(plan.itemOps, { ordered: true, session });
    }
  };
  const client = clientOf(models);
  if (!client || !(await supportsTransactions(client))) return write();
  const session = client.startSession();
  try {
    await session.withTransaction(() => write(session));
  } finally {
    await session.endSession();
  }
}

// ─── Prévia e aplicação (sem HTTP) ─────────────────────────────────────────

export interface ICsvRunResult {
  status: number;
  body: Record<string, unknown>;
}

const CSV_KIND = 'csv';

/**
 * Planeja um lote de entradas (ex.: várias tabelas BBCode, cada uma indo para
 * sua própria categoria) sobre uma única foto do banco, atualizando o snapshot
 * em memória entre elas para evitar colisões de slug/chave e mesclar colunas
 * quando duas tabelas apontam para a mesma categoria existente.
 */
export function buildCsvBatchPlan(
  inputs: readonly ICsvImportInput[],
  snapshot: ICsvSnapshot,
  options: { apply?: boolean } = {}
): ICsvPlan {
  if (inputs.length === 0) {
    throw new CsvImportError('empty', 'Nenhuma tabela selecionada.');
  }
  if (inputs.length === 1) return buildCsvPlan(inputs[0], snapshot, options);

  const workingSnap: ICsvSnapshot = {
    categories: snapshot.categories.map((c) => ({ ...c })),
    items: snapshot.items.map((i) => ({ ...i })),
    shops: snapshot.shops,
  };

  const categoryDocs: Doc[] = [];
  const categoryUpdates: ICsvCategoryUpdate[] = [];
  const itemOps: AnyBulkWriteOperation<Doc>[] = [];
  const categoryReports: ICsvCategoryReport[] = [];
  const pending: ICsvPending[] = [];
  const skippedRows: ICsvSkippedRow[] = [];
  const warnings: string[] = [];
  const sheetImpact: ISheetImpact[] = [];
  const metas: Record<string, ICategoryMeta | undefined> = {};
  let totalRows = 0;
  let offShopMatches = 0;

  for (const input of inputs) {
    const plan = buildCsvPlan(input, workingSnap, options);
    categoryDocs.push(...plan.categoryDocs);
    if (plan.categoryUpdates?.length) {
      for (const upd of plan.categoryUpdates) {
        const existingIdx = categoryUpdates.findIndex(
          (u) => String(u._id) === String(upd._id)
        );
        if (existingIdx >= 0) categoryUpdates[existingIdx] = upd;
        else categoryUpdates.push(upd);
      }
      // Atualiza o snapshot em memória para a próxima tabela ver as colunas novas.
      for (const upd of plan.categoryUpdates) {
        const idx = workingSnap.categories.findIndex(
          (c) => String(c._id) === String(upd._id)
        );
        if (idx >= 0) {
          workingSnap.categories[idx] = {
            ...workingSnap.categories[idx],
            ...upd.set,
          };
        }
      }
    }
    for (const doc of plan.categoryDocs) {
      workingSnap.categories.push(doc as ISnapCategory);
      if (input.categoryMeta && doc.key) {
        metas[String(doc.key)] = input.categoryMeta;
      }
    }
    // Registra itens inseridos para evitar colisão de slug/nome entre tabelas.
    for (const op of plan.itemOps) {
      if ('insertOne' in op && op.insertOne?.document) {
        workingSnap.items.push(op.insertOne.document as ISnapItem);
      }
    }
    itemOps.push(...plan.itemOps);
    categoryReports.push(...plan.report.categories);
    pending.push(...plan.report.pending);
    skippedRows.push(...plan.report.skippedRows);
    warnings.push(...plan.report.warnings);
    sheetImpact.push(...plan.report.sheetImpact);
    totalRows += plan.report.rows;
    offShopMatches += plan.report.totals.offShopMatches;
  }

  const totals = {
    created: sum(categoryReports, 'created'),
    updated: sum(categoryReports, 'updated'),
    unchanged: sum(categoryReports, 'unchanged'),
    skipped: sum(categoryReports, 'skipped'),
    newCategories: categoryDocs.length,
    skippedRows: skippedRows.length,
    offShopMatches,
  };
  const report: ICsvImportReport = {
    mode: 'many',
    existing: inputs[0].existing,
    apply: !!options.apply,
    delimiter: ',',
    headers: [],
    categoryColumn: null,
    rows: totalRows,
    categories: categoryReports,
    pending,
    skippedRows,
    warnings: [...new Set(warnings)],
    totals,
    sheetImpact,
    canApply: pending.length === 0,
    changed:
      totals.created + totals.updated + totals.newCategories > 0 ||
      categoryUpdates.length > 0,
  };
  const baseHash = fingerprintOfCsv(report);
  const fingerprint =
    Object.keys(metas).length > 0
      ? createHash('sha1')
          .update(stableStringify({ baseHash, metas }))
          .digest('hex')
      : baseHash;

  return {
    report,
    fingerprint,
    categoryDocs,
    categoryUpdates,
    itemOps,
  };
}

export async function planCsvBatch(
  inputs: readonly ICsvImportInput[],
  models: IItemModels = defaultModels(),
  options: { apply?: boolean } = {}
): Promise<ICsvPlan> {
  return buildCsvBatchPlan(inputs, await loadCsvSnapshot(models), options);
}

/**
 * Prévia → aplicar, com a mesma trava, o mesmo cache e as mesmas respostas do
 * import do fórum (`busy`, `preview-expired`, `plan-changed`). No "aplicar" vale
 * a entrada guardada na prévia; o corpo só traz `previewId`.
 */
export async function runCsvImport(args: {
  body: Record<string, unknown>;
  /** Entrada já validada (usada pela rota de BBCode, sem alterar a rota CSV). */
  input?: ICsvImportInput;
  /** Lote de entradas já validadas (usado pelo BBCode no modo separado). */
  batch?: ICsvImportInput[];
  cache: IImportCache;
  userId: string;
  now?: () => number;
  models?: IItemModels;
}): Promise<ICsvRunResult> {
  const { body, input: prevalidated, batch, cache, userId, models } = args;
  const now = args.now ?? Date.now;
  const apply = body.apply === true;
  const id = typeof body.previewId === 'string' ? body.previewId : '';
  const fail = (
    status: number,
    reason: string,
    error: string,
    extra: Record<string, unknown> = {}
  ): ICsvRunResult => ({ status, body: { error, reason, ...extra } });

  const result = await withImportLock(
    cache,
    async (): Promise<ICsvRunResult> => {
      try {
        let payload: ICsvImportInput | { batch: ICsvImportInput[] };
        let approved = '';
        if (apply) {
          const cached = findPreview(cache, id, userId, CSV_KIND, now());
          if (!cached) {
            return fail(
              409,
              'preview-expired',
              'A prévia expirou; gere uma nova.'
            );
          }
          payload = cached.payload as
            ICsvImportInput | { batch: ICsvImportInput[] };
          approved = cached.fingerprint;
          // A prévia só sai do cache ao gravar (ou ao falhar de um jeito que
          // pode ter gravado algo); o erro de validação a deixa valendo.
        } else if (batch && batch.length > 0) {
          payload = { batch };
        } else {
          payload = prevalidated ?? readCsvImportBody(body);
        }

        const plan =
          'batch' in payload
            ? await planCsvBatch(payload.batch, models, { apply })
            : await planCsvImport(payload, models, { apply });
        if (!apply) {
          const previewId = plan.report.canApply
            ? storePreview(
                cache,
                {
                  userId,
                  kind: CSV_KIND,
                  payload,
                  fingerprint: plan.fingerprint,
                },
                now()
              )
            : null;
          return {
            status: 200,
            body: { applied: false, previewId, report: plan.report },
          };
        }

        if (plan.fingerprint !== approved) {
          // A prévia velha não vale mais; a nova só existe se puder ser aplicada.
          cache.previews.delete(id);
          const previewId = plan.report.canApply
            ? storePreview(
                cache,
                {
                  userId,
                  kind: CSV_KIND,
                  payload,
                  fingerprint: plan.fingerprint,
                },
                now()
              )
            : null;
          return fail(
            409,
            'plan-changed',
            'O catálogo mudou desde a prévia; confira o novo plano antes de aplicar.',
            {
              applied: false,
              previewId,
              report: { ...plan.report, apply: false },
            }
          );
        }
        await writeCsvPlan(plan, models);
        // Cada prévia serve a um único "Aplicar".
        cache.previews.delete(id);
        return {
          status: 200,
          body: { applied: true, previewId: null, report: plan.report },
        };
      } catch (error) {
        if (error instanceof CsvImportError) {
          return fail(
            error.status,
            error.reason,
            error.message,
            error.details ?? {}
          );
        }
        // Falha do banco (inclusive 11000): sem transação o lote pode ter
        // gravado em parte; a prévia não é reaproveitada, gere outra.
        if (apply) cache.previews.delete(id);
        throw error;
      }
    }
  );
  return (
    result ??
    fail(409, 'busy', 'Já há uma importação em andamento. Aguarde terminar.')
  );
}
