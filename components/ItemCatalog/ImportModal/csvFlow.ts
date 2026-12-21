import type {
  ICsvCategoryReport,
  ICsvImportReport,
  ICsvItemDetail,
} from '@/services/itemCsvImport.service';
import type { ICategoryView } from '@/lib/itemCatalog';
import {
  CSV_MAX_BYTES,
  detectSingleShape,
  guessCategoryColumn,
  matchCategoryValue,
  parseCsv,
  type CsvDelimiter,
  type CsvGrid,
  type ICsvCategory,
} from '@/lib/itemCsv';
import { norm, type IColumnDef } from '@/lib/itemColumns';

/**
 * Regras puras da importação por planilha (leitura do arquivo, estados dos
 * valores de categoria, corpo da requisição, totais e avisos da revisão). Sem
 * React: roda nos testes.
 */

export type CsvMode = 'single' | 'many';
export type CsvExisting = 'update' | 'skip';
export type CsvReport = ICsvImportReport;
export type CsvCategoryReport = ICsvCategoryReport;
export type CsvItem = ICsvItemDetail;

export interface ICsvResponse {
  reason?: string;
  applied: boolean;
  previewId: string | null;
  report: CsvReport;
}

// ─── Problemas (erros do arquivo e da requisição) ──────────────────────────

// `file`: volta ao passo Arquivo; `target`: ao passo da categoria; `general`:
// mensagem no rodapé (sessão, conexão, servidor).
export type ProblemScope = 'file' | 'target' | 'general';

export interface ICsvProblem {
  reason: string;
  title: string;
  text: string;
  scope: ProblemScope;
  // `no-category-column`: os cabeçalhos para escolher a coluna.
  headers?: string[];
}

const PROBLEMS: Record<string, { title: string; scope: ProblemScope }> = {
  'too-large': { title: 'Arquivo grande demais', scope: 'file' },
  'too-many-rows': { title: 'Linhas demais', scope: 'file' },
  'too-many-columns': { title: 'Colunas demais', scope: 'file' },
  'cell-too-long': { title: 'Célula grande demais', scope: 'file' },
  'header-too-long': { title: 'Cabeçalho grande demais', scope: 'file' },
  empty: { title: 'Nenhum item na planilha', scope: 'file' },
  'invalid-csv': { title: 'Não consegui ler a planilha', scope: 'file' },
  'bad-input': { title: 'Não consegui ler a planilha', scope: 'file' },
  'no-name-column': { title: 'Falta a coluna do nome', scope: 'file' },
  'ambiguous-single': {
    title: 'Esta planilha tem mais de um item',
    scope: 'file',
  },
  'no-category-column': {
    title: 'Escolha a coluna da categoria',
    scope: 'target',
  },
  'unknown-category': { title: 'Categoria não encontrada', scope: 'target' },
  'category-off-shop': { title: 'Categoria fora da loja', scope: 'target' },
  'bad-column-map': { title: 'Coluna não encontrada', scope: 'target' },
  'bad-columns': { title: 'Colunas inválidas', scope: 'target' },
  'pending-categories': {
    title: 'Faltam categorias para resolver',
    scope: 'target',
  },
};

// Dica depois da mensagem do servidor, só onde muda o que a pessoa faz.
const HINTS: Record<string, string> = {
  'too-large': 'Exporte só as colunas usadas ou divida a planilha em duas.',
  empty: 'Confira se exportou a aba certa.',
};

/** O texto da tela para um erro (do cliente ou da API). */
export function problemOf(
  reason: string,
  message: string,
  headers?: string[]
): ICsvProblem {
  const known = PROBLEMS[reason];
  const hint = HINTS[reason];
  const text =
    reason === 'empty' && /vazio/.test(message)
      ? 'O arquivo está vazio. Confira se exportou a aba certa.'
      : hint && !message.includes(hint)
        ? `${message} ${hint}`
        : message;
  return {
    reason,
    title: known?.title ?? 'Não foi possível concluir',
    text,
    scope: known?.scope ?? 'general',
    ...(headers ? { headers } : {}),
  };
}

/** Motivo de um erro do leitor (`parseCsv`), pelas frases dele. */
export function parseReason(message: string): string {
  const rules: [RegExp, string][] = [
    [/passa de 1 MB/, 'too-large'],
    [/colunas; o máximo/, 'too-many-columns'],
    [/linhas; o máximo/, 'too-many-rows'],
    [/cabeçalho passa/, 'header-too-long'],
    [/célula passa/, 'cell-too-long'],
    [/vazio/, 'empty'],
  ];
  return rules.find(([re]) => re.test(message))?.[1] ?? 'invalid-csv';
}

// ─── Leitura da planilha ───────────────────────────────────────────────────

export interface ICsvSheet {
  grid: CsvGrid;
  delimiter: CsvDelimiter;
  // Linhas de dados (sem o cabeçalho) e colunas.
  rows: number;
  cols: number;
  problem: ICsvProblem | null;
  // Células com cara de acento trocado (Ã§, Ã£…).
  garbled: number;
}

const EMPTY_SHEET: ICsvSheet = {
  grid: [],
  delimiter: ';',
  rows: 0,
  cols: 0,
  problem: null,
  garbled: 0,
};

// "Ã" ou "Â" seguidos de um caractere latino de 0xA0 a 0xBF: UTF-8 lido como
// Windows-1252.
const GARBLED = /[ÃÂ][\u00a0-\u00bf]/;

export const garbledCount = (grid: CsvGrid): number =>
  grid.reduce((n, row) => n + row.filter((c) => GARBLED.test(c)).length, 0);

/**
 * Lê o texto no cliente para mostrar o que o servidor vai ver e já recusar
 * o que ele recusaria. No modo um item, só barra o que é claramente uma
 * tabela de vários itens; o resto fica por conta do servidor (ele conhece as
 * colunas da categoria).
 */
export function readSheet(text: string, mode: CsvMode): ICsvSheet {
  if (text.trim() === '') return EMPTY_SHEET;
  const parsed = parseCsv(text);
  if (parsed.error) {
    return {
      ...EMPTY_SHEET,
      delimiter: parsed.delimiter,
      problem: problemOf(parseReason(parsed.error), parsed.error),
    };
  }
  const { grid, delimiter } = parsed;
  const base: ICsvSheet = {
    grid,
    delimiter,
    rows: grid.length - 1,
    cols: grid[0]?.length ?? 0,
    problem: null,
    garbled: garbledCount(grid),
  };
  if (grid.length < 2) {
    return {
      ...base,
      problem: problemOf('empty', 'Só há a linha de cabeçalho.'),
    };
  }
  if (mode === 'single' && grid.length > 2 && grid[0].length !== 2) {
    return {
      ...base,
      problem: problemOf(
        'ambiguous-single',
        `Em “um item”, a planilha precisa ser duas colunas (campo | valor) ou um cabeçalho com uma linha só. Aqui há cabeçalho e ${grid.length - 1} linhas.`
      ),
    };
  }
  return base;
}

/** O arquivo passa do limite antes mesmo de ser lido? */
export const tooBig = (size: number): boolean => size > CSV_MAX_BYTES;

export const DELIMITER_LABELS: Record<CsvDelimiter, string> = {
  ',': 'vírgula',
  ';': 'ponto e vírgula',
  '\t': 'tabulação',
};

/** "1,2 KB" / "2,4 MB". */
export function sizeLabel(bytes: number): string {
  const fmt = (n: number) =>
    n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (bytes >= 1024 * 1024) return `${fmt(bytes / (1024 * 1024))} MB`;
  return `${fmt(Math.max(bytes, 1) / 1024)} KB`;
}

export type CsvEncoding = 'auto' | 'utf-8' | 'windows-1252';

export const ENCODING_LABELS: Record<CsvEncoding, string> = {
  auto: 'Automática',
  'utf-8': 'UTF-8',
  'windows-1252': 'Windows-1252 (Excel)',
};

/** Bytes → texto na codificação escolhida (sem BOM). */
export function decodeAs(bytes: Uint8Array, encoding: CsvEncoding): string {
  const label = encoding === 'auto' ? 'utf-8' : encoding;
  let text: string;
  try {
    text = new TextDecoder(label, { fatal: encoding === 'auto' }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Bytes → base64, em pedaços (o `btoa` não aguenta um arquivo inteiro de uma vez). */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// ─── Modo um item: linha e colunas ─────────────────────────────────────────

export interface ISingleRow {
  headers: string[];
  row: string[];
}

/** Campo → valor do item único, como o servidor o lê. */
export function singleRowOf(grid: CsvGrid): ISingleRow | null {
  const read = detectSingleShape(grid);
  return 'error' in read ? null : { headers: read.headers, row: read.row };
}

/** Rótulo do campo bate exatamente com a coluna (senão, "nome parecido"). */
export function isExactColumn(header: string, def: IColumnDef): boolean {
  const key = norm(header);
  return (
    key === norm(def.label) ||
    (def.forumHeader !== undefined && key === norm(def.forumHeader))
  );
}

// ─── Modo vários: valores da coluna de categoria ──────────────────────────

export const collapse = (text: string): string =>
  text.replace(/\s+/g, ' ').trim();

/** O mesmo mapa de categorias que o servidor usa para casar valores. */
export const matchableOf = (
  categories: readonly ICategoryView[]
): ICsvCategory[] =>
  categories.map((c) => ({ key: c.key, name: c.name, slug: c.slug }));

/** A coluna de categoria que o servidor adivinharia (índice) ou `null`. */
export const guessedColumn = (
  grid: CsvGrid,
  categories: readonly ICategoryView[]
): number | null =>
  grid.length < 2
    ? null
    : guessCategoryColumn(grid[0], grid.slice(1), matchableOf(categories));

export type ValueState =
  | { kind: 'match'; key: string }
  | { kind: 'suggestion'; key: string }
  | { kind: 'ambiguous'; keys: string[] }
  | { kind: 'new' }
  | { kind: 'off-shop'; message: string }
  | { kind: 'blank' };

export interface ICsvValue {
  // Como aparece na planilha (primeira grafia); '' = sem categoria.
  value: string;
  rows: number;
  state: ValueState;
}

/** Valores distintos da coluna (sem caixa/acento) com a contagem e o estado. */
export function valuesOf(
  grid: CsvGrid,
  column: number,
  categories: readonly ICategoryView[]
): ICsvValue[] {
  const matchable = matchableOf(categories);
  const byId = new Map<string, ICsvValue>();
  for (const row of grid.slice(1)) {
    const value = collapse(row[column] ?? '');
    const id = norm(value);
    const found = byId.get(id);
    if (found) {
      found.rows += 1;
      continue;
    }
    byId.set(id, { value, rows: 1, state: stateOf(value, matchable) });
  }
  // Primeiro o que pede decisão, o vazio por último.
  const order = (v: ICsvValue) =>
    v.state.kind === 'blank'
      ? 9
      : v.state.kind === 'ambiguous' || v.state.kind === 'off-shop'
        ? 0
        : v.state.kind === 'suggestion'
          ? 1
          : v.state.kind === 'new'
            ? 2
            : 3;
  return [...byId.values()].sort((a, b) => order(a) - order(b));
}

function stateOf(value: string, matchable: ICsvCategory[]): ValueState {
  if (norm(value) === '') return { kind: 'blank' };
  const match = matchCategoryValue(value, matchable);
  switch (match.kind) {
    case 'exact':
      return { kind: 'match', key: match.category.key };
    case 'suggestion':
      return { kind: 'suggestion', key: match.category.key };
    case 'ambiguous':
      return { kind: 'ambiguous', keys: match.candidates.map((c) => c.key) };
    default:
      return match.reason
        ? { kind: 'off-shop', message: match.reason }
        : { kind: 'new' };
  }
}

export type CsvChoice =
  { kind: 'key'; key: string } | { kind: 'create' } | { kind: 'skip' };

export type CsvChoices = Record<string, CsvChoice | undefined>;

/** A escolha começa na sugestão; ambíguo e fora da loja esperam a staff. */
export function initialChoices(values: readonly ICsvValue[]): CsvChoices {
  const out: CsvChoices = {};
  for (const v of values) {
    if (v.state.kind === 'suggestion') {
      out[norm(v.value)] = { kind: 'key', key: v.state.key };
    }
  }
  return out;
}

/** Valores que ainda precisam de uma decisão (travam o "Revisar"). */
export function unresolved(
  values: readonly ICsvValue[],
  choices: CsvChoices
): ICsvValue[] {
  return values.filter(
    (v) =>
      (v.state.kind === 'ambiguous' || v.state.kind === 'off-shop') &&
      !choices[norm(v.value)]
  );
}

// ─── Corpo da requisição ───────────────────────────────────────────────────

export type CsvResolutionBody =
  | { value: string; key: string }
  | { value: string; create: true }
  | { value: string; skip: true };

export interface ICsvRequestInput {
  mode: CsvMode;
  // Texto já decodificado, ou os bytes em base64 (o servidor decodifica).
  csv?: string;
  csvBase64?: string;
  existing: CsvExisting;
  // `single`: o destino. `many`: onde entram as linhas sem categoria; sem
  // coluna de categoria, o destino de todas.
  categoryKey?: string | null;
  categoryColumn?: string | null;
  // `many` com a coluna de categoria ligada.
  values?: readonly ICsvValue[];
  choices?: CsvChoices;
  // `many` sem coluna de categoria, mas com uma que o servidor adivinharia:
  // manda todos os valores dela para o destino.
  forceAll?: readonly ICsvValue[];
  columnMap?: Record<string, string>;
  // `many`: a seção das categorias novas (obrigatória quando houver alguma).
  newCategoryShop?: string | null;
}

/** Alguma categoria vai nascer (valor sem par ou "criar nova" escolhido)? */
export function needsNewShop(
  values: readonly ICsvValue[],
  choices: CsvChoices
): boolean {
  return values.some(
    (v) =>
      v.state.kind !== 'blank' &&
      (choices[norm(v.value)]?.kind === 'create' ||
        (v.state.kind === 'new' && !choices[norm(v.value)]))
  );
}

export function resolutionsOf(
  values: readonly ICsvValue[],
  choices: CsvChoices
): CsvResolutionBody[] {
  const out: CsvResolutionBody[] = [];
  for (const v of values) {
    if (v.state.kind === 'blank') continue;
    const choice = choices[norm(v.value)];
    if (!choice) continue;
    if (choice.kind === 'key') out.push({ value: v.value, key: choice.key });
    else if (choice.kind === 'create') {
      out.push({ value: v.value, create: true });
    } else out.push({ value: v.value, skip: true });
  }
  return out;
}

/** O corpo do `POST /api/items/import/csv` (sem `apply`/`previewId`). */
export function requestBodyOf(
  input: ICsvRequestInput
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    mode: input.mode,
    existing: input.existing,
    createMissingColumns: true,
  };
  if (input.csvBase64 !== undefined) body.csvBase64 = input.csvBase64;
  else body.csv = input.csv ?? '';
  if (input.categoryKey) body.categoryKey = input.categoryKey;
  if (input.mode === 'many') {
    if (input.categoryColumn) body.categoryColumn = input.categoryColumn;
    let resolutions: CsvResolutionBody[] = [];
    if (input.forceAll && input.categoryKey) {
      const key = input.categoryKey;
      resolutions = input.forceAll
        .filter((v) => v.state.kind !== 'blank')
        .map((v) => ({ value: v.value, key }));
    } else if (input.values) {
      resolutions = resolutionsOf(input.values, input.choices ?? {});
    }
    if (resolutions.length) body.resolutions = resolutions;
    if (input.newCategoryShop) body.newCategoryShop = input.newCategoryShop;
  } else if (input.columnMap && Object.keys(input.columnMap).length) {
    // Pares, nunca objeto: a rota descarta chaves com `$` ou `.`.
    body.columnMap = Object.entries(input.columnMap);
  }
  return body;
}

// ─── Resposta da gravação ──────────────────────────────────────────────────

export type CsvApplyOutcome =
  | { kind: 'done' }
  | { kind: 'expired' }
  | { kind: 'changed' }
  | { kind: 'busy' }
  | { kind: 'rejected' }
  | { kind: 'partial' };

/** Traduz a resposta do `POST` com `apply: true` no que a tela faz. */
export function classifyCsvApply(res: {
  ok: boolean;
  status: number;
  data: { reason?: string };
}): CsvApplyOutcome {
  if (res.ok) return { kind: 'done' };
  if (res.data.reason === 'preview-expired') return { kind: 'expired' };
  if (res.data.reason === 'plan-changed') return { kind: 'changed' };
  if (res.status === 409) return { kind: 'busy' };
  if (res.status === 0 || res.status >= 500) return { kind: 'partial' };
  return { kind: 'rejected' };
}

// ─── Totais e avisos da revisão ────────────────────────────────────────────

export interface ICsvTotals {
  created: number;
  updated: number;
  unchanged: number;
  // Itens que já existiam e foram pulados a pedido.
  skipped: number;
  newCategories: number;
  /** Colunas novas que serão criadas em categorias já existentes. */
  newColumns: number;
  // Linhas que ficaram de fora por falta de categoria.
  noCategoryLines: number[];
  toApply: number;
  warnings: number;
  // Categorias tocadas: com algo a gravar, coluna nova ou nova categoria.
  touched: CsvCategoryReport[];
}

export function totalsOf(report: CsvReport): ICsvTotals {
  const t = report.totals;
  const hasNewCol = (c: CsvCategoryReport) =>
    !c.isNew && c.columns.some((col) => col.status === 'new');
  const newColumns = report.categories.reduce(
    (n, c) =>
      n +
      (c.isNew ? 0 : c.columns.filter((col) => col.status === 'new').length),
    0
  );
  const touched = report.categories.filter(
    (c) => c.isNew || c.created > 0 || c.updated > 0 || hasNewCol(c)
  );
  return {
    created: t.created,
    updated: t.updated,
    unchanged: t.unchanged,
    skipped: t.skipped,
    newCategories: t.newCategories,
    newColumns,
    noCategoryLines: report.skippedRows
      .filter((r) => r.reason === 'no-category')
      .map((r) => r.line),
    toApply: t.created + t.updated + t.newCategories + newColumns,
    warnings: warningGroupsOf(report).total,
    touched,
  };
}

export interface ICsvWarningEntry {
  title: string | null;
  message: string;
}

export interface ICsvWarningBlock {
  // Categoria (ou "Planilha") a que os avisos pertencem.
  group: string;
  entries: ICsvWarningEntry[];
}

export interface ICsvWarningGroups {
  cells: ICsvWarningBlock[];
  rows: ICsvWarningBlock[];
  columns: ICsvWarningBlock[];
  sheet: ICsvWarningEntry[];
  total: number;
}

const count = (blocks: ICsvWarningBlock[]) =>
  blocks.reduce((n, b) => n + b.entries.length, 0);

/** Os avisos da prévia: células recusadas, linhas, colunas e da planilha. */
export function warningGroupsOf(report: CsvReport): ICsvWarningGroups {
  const cells: ICsvWarningBlock[] = [];
  const columns: ICsvWarningBlock[] = [];
  for (const cat of report.categories) {
    const itemWarnings = cat.items.flatMap((i) =>
      i.warnings.map((message) => ({ title: i.name, message }))
    );
    if (itemWarnings.length) {
      cells.push({ group: cat.name, entries: itemWarnings });
    }
    const colWarnings = cat.columns.flatMap((c) => [
      ...c.warnings.map((message) => ({ title: c.header, message })),
      ...(c.status === 'unmapped'
        ? [
            {
              title: c.header,
              message: `${cat.name} não tem esta coluna: fica de fora.`,
            },
          ]
        : []),
    ]);
    if (colWarnings.length) {
      columns.push({ group: cat.name, entries: colWarnings });
    }
  }
  const rowEntries = report.skippedRows
    .filter((r) => r.reason === 'duplicate-name' || r.reason === 'no-name')
    .map((r) => ({
      title: r.name || `Linha ${r.line}`,
      message: `Linha ${r.line}: ${r.message}`,
    }));
  const rows = rowEntries.length
    ? [{ group: 'Linhas', entries: rowEntries }]
    : [];
  // Avisos gerais que não repetem o que já aparece nos grupos acima.
  const sheet = report.warnings
    .filter((w) => !/sem categoria (foi|foram) pulada/.test(w))
    .map((message) => ({ title: null, message }));
  return {
    cells,
    rows,
    columns,
    sheet,
    total: count(cells) + count(rows) + count(columns) + sheet.length,
  };
}

/** Itens da prévia que já existiam (atualizados, iguais ou pulados por isso). */
export function existingCount(report: CsvReport): number {
  return report.categories.reduce(
    (n, c) =>
      n +
      c.items.filter(
        (i) =>
          i.status === 'updated' ||
          i.status === 'unchanged' ||
          (i.status === 'skipped' && i.reason === 'exists')
      ).length,
    0
  );
}

/** Colunas (da categoria) que a tabela de itens novos mostra, na ordem dela. */
export function tableColumns(
  category: CsvCategoryReport,
  defs: readonly IColumnDef[]
): { id: string; label: string }[] {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const out: { id: string; label: string }[] = [];
  for (const col of category.columns) {
    if (!col.columnId || seen.has(col.columnId)) continue;
    const def = byId.get(col.columnId);
    if (col.role === 'name' || col.role === 'image' || def?.role === 'name') {
      continue;
    }
    if (def?.role === 'image') continue;
    seen.add(col.columnId);
    out.push({
      id: col.columnId,
      label: col.label ?? def?.label ?? col.header,
    });
  }
  return out;
}
