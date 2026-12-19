/**
 * Leitor de CSV da importação de itens e utilidades de casamento (cabeçalhos,
 * categorias). Puro (sem I/O, sem banco): roda no cliente e no servidor.
 * `npm run test:item-csv`.
 *
 * Células são preservadas tal qual (inclusive "=", "+2", "-", "—"); nada aqui
 * "sanea" fórmulas. Resoluções do usuário devem ser sempre ARRAYS de pares,
 * nunca objetos com o valor digitado como chave (`__proto__`).
 */

import { norm, roleOfHeader, type IColumnDef } from './itemColumns';

// ─── Limites ───────────────────────────────────────────────────────────────

export const CSV_MAX_BYTES = 1024 * 1024;
export const CSV_MAX_ROWS = 500;
export const CSV_MAX_COLUMNS = 31;
export const CSV_MAX_CELL = 4000;
export const CSV_MAX_HEADER = 60;

export type CsvDelimiter = ';' | ',' | '\t';
export type CsvGrid = string[][];

/** Par [valor do usuário, resolução]: array, nunca objeto indexado pelo valor. */
export type CsvResolution = [string, string];

export interface ICsvParseResult {
  // Primeira linha inclusa (cabeçalho); linhas já regularizadas à largura dele.
  grid: CsvGrid;
  delimiter: CsvDelimiter;
  warnings: string[];
  // Preenchido quando o arquivo não pôde ser lido (mensagem em pt-BR).
  error?: string;
}

// ─── Bytes → texto ─────────────────────────────────────────────────────────

/** UTF-8 estrito; se não for UTF-8 válido, cai para windows-1252. Sem BOM. */
export function decodeCsvBytes(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// ─── Parser ────────────────────────────────────────────────────────────────

const DELIMITERS: CsvDelimiter[] = [';', '\t', ','];

/** Troca caracteres de controle (menos \n, \r e \t) por nada. */
function stripControls(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    const control = (c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 127;
    if (!control) out += text[i];
  }
  return out;
}

/**
 * Separador pelas primeiras linhas, contando só fora de aspas. Vírgula entre
 * dígitos ("1,5kg") não conta. Vence o separador mais regular, depois o mais
 * frequente; empate: `;`, tab, `,`.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  const lines: Record<CsvDelimiter, number>[] = [];
  let counts: Record<CsvDelimiter, number> = { ';': 0, '\t': 0, ',': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length && lines.length < 10; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      if (counts[';'] + counts['\t'] + counts[','] > 0 || lines.length)
        lines.push(counts);
      counts = { ';': 0, '\t': 0, ',': 0 };
    } else if (!inQuotes) {
      if (ch === ';' || ch === '\t') counts[ch] += 1;
      else if (ch === ',') {
        const digits = /\d/;
        if (!(digits.test(text[i - 1] ?? '') && digits.test(text[i + 1] ?? '')))
          counts[','] += 1;
      }
    }
  }
  if (lines.length < 10) lines.push(counts);
  let best: CsvDelimiter = ';';
  let bestScore: [number, number] = [-1, -1];
  for (const d of DELIMITERS) {
    const values = lines.map((l) => l[d]);
    const tally = new Map<number, number>();
    for (const v of values) tally.set(v, (tally.get(v) ?? 0) + 1);
    let mode = 0;
    let modeN = 0;
    for (const [v, n] of tally)
      if (v > 0 && (n > modeN || (n === modeN && v > mode))) {
        mode = v;
        modeN = n;
      }
    const score: [number, number] = [modeN, mode];
    if (
      score[0] > bestScore[0] ||
      (score[0] === bestScore[0] && score[1] > bestScore[1])
    ) {
      best = d;
      bestScore = score;
    }
  }
  return bestScore[0] <= 0 ? ';' : best;
}

const fail = (
  delimiter: CsvDelimiter,
  error: string,
  warnings: string[] = []
): ICsvParseResult => ({ grid: [], delimiter, warnings, error });

/** CSV RFC 4180. Nunca lança: erros vêm em `error` (pt-BR). */
export function parseCsv(
  input: string,
  options: { delimiter?: CsvDelimiter } = {}
): ICsvParseResult {
  const warnings: string[] = [];
  if (input.length > CSV_MAX_BYTES)
    return fail(';', 'O arquivo passa de 1 MB. Divida em arquivos menores.');
  let text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  text = stripControls(text);
  const delimiter = options.delimiter ?? detectDelimiter(text);

  const rows: CsvGrid = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let atFieldStart = true;
  const endCell = () => {
    row.push(cell);
    cell = '';
    atFieldStart = true;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
    } else if (ch === delimiter) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else {
      cell += ch;
      atFieldStart = false;
    }
  }
  if (inQuotes)
    return fail(
      delimiter,
      'Há aspas abertas que nunca fecham. Confira o arquivo.',
      warnings
    );
  if (cell !== '' || row.length) endRow();

  const filled = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!filled.length) return fail(delimiter, 'O arquivo está vazio.', warnings);

  const header = filled[0].map((c) => c.trim());
  while (header.length > 1 && header[header.length - 1] === '') header.pop();
  const width = header.length;
  if (width > CSV_MAX_COLUMNS)
    return fail(
      delimiter,
      `A tabela tem ${width} colunas; o máximo é ${CSV_MAX_COLUMNS}.`
    );
  if (filled.length - 1 > CSV_MAX_ROWS)
    return fail(
      delimiter,
      `A tabela tem ${filled.length - 1} linhas; o máximo é ${CSV_MAX_ROWS}. Divida em arquivos menores.`
    );
  const long = header.find((h) => h.length > CSV_MAX_HEADER);
  if (long !== undefined)
    return fail(
      delimiter,
      `Um cabeçalho passa de ${CSV_MAX_HEADER} caracteres ("${long.slice(0, 20)}…").`
    );

  const grid: CsvGrid = [header];
  for (let r = 1; r < filled.length; r += 1) {
    const source = filled[r];
    const line = r + 1;
    if (source.length > width) {
      const extra = source.slice(width).some((c) => c.trim() !== '');
      if (extra)
        warnings.push(
          `Linha ${line}: tem ${source.length} colunas e o cabeçalho ${width}; as colunas a mais foram ignoradas.`
        );
    } else if (source.length < width) {
      warnings.push(
        `Linha ${line}: tem ${source.length} colunas e o cabeçalho ${width}; as que faltam ficaram vazias.`
      );
    }
    const cells: string[] = [];
    for (let c = 0; c < width; c += 1) {
      const value = source[c] ?? '';
      if (value.length > CSV_MAX_CELL)
        return fail(
          delimiter,
          `Linha ${line}: uma célula passa de ${CSV_MAX_CELL} caracteres.`
        );
      cells.push(value);
    }
    grid.push(cells);
  }
  return { grid, delimiter, warnings };
}

// ─── Modo "um item" ────────────────────────────────────────────────────────

export type SingleShape =
  | { shape: 'vertical' | 'horizontal'; headers: string[]; row: string[] }
  | { error: string };

type LabelDef = Pick<IColumnDef, 'label' | 'forumHeader' | 'role'>;

const matchesLabel = (cell: string, defs?: readonly LabelDef[]): boolean => {
  const key = norm(cell);
  if (!key) return false;
  if (defs) {
    return defs.some(
      (d) =>
        norm(d.label) === key ||
        (d.forumHeader !== undefined && norm(d.forumHeader) === key)
    );
  }
  return roleOfHeader(cell, 'v2') !== null;
};

/**
 * Um item só: 2 colunas cuja 1ª coluna são rótulos = vertical (campo|valor);
 * senão exatamente uma linha de dados = horizontal; mais = erro.
 */
export function detectSingleShape(
  grid: CsvGrid,
  defs?: readonly LabelDef[]
): SingleShape {
  if (grid.length < 2) return { error: 'O arquivo não tem linhas de dados.' };
  if (grid[0].length === 2) {
    const matches = grid.filter((r) => matchesLabel(r[0], defs)).length;
    if (matches * 2 > grid.length) {
      const pairs = grid.filter((r) => r[0].trim() !== '');
      return {
        shape: 'vertical',
        headers: pairs.map((r) => r[0].trim()),
        row: pairs.map((r) => r[1]),
      };
    }
  }
  if (grid.length === 2)
    return { shape: 'horizontal', headers: grid[0], row: grid[1] };
  return {
    error:
      'A tabela tem mais de um item. Use "Importar vários" para importar uma tabela com várias linhas.',
  };
}

// ─── Cabeçalhos ↔ colunas da categoria ─────────────────────────────────────

export interface IHeaderMatch {
  // Para cada cabeçalho (por índice): id da coluna ou null.
  byIndex: (string | null)[];
  // Índices dos cabeçalhos sem coluna correspondente.
  unmapped: number[];
}

/** Casa por rótulo, depois cabeçalho do fórum, depois papel. Cada coluna 1x. */
export function matchHeadersToDefs(
  headers: readonly string[],
  defs: readonly IColumnDef[]
): IHeaderMatch {
  const byIndex: (string | null)[] = headers.map(() => null);
  const taken = new Set<string>();
  const pass = (find: (h: string) => IColumnDef | undefined) => {
    headers.forEach((h, i) => {
      if (byIndex[i] !== null || !norm(h)) return;
      const def = find(h);
      if (def && !taken.has(def.id)) {
        byIndex[i] = def.id;
        taken.add(def.id);
      }
    });
  };
  pass((h) => defs.find((d) => norm(d.label) === norm(h) && !taken.has(d.id)));
  pass((h) =>
    defs.find(
      (d) =>
        d.forumHeader !== undefined &&
        norm(d.forumHeader) === norm(h) &&
        !taken.has(d.id)
    )
  );
  const hasNome = headers.some((h) => norm(h) === 'nome');
  pass((h) => {
    const role = roleOfHeader(h, 'v2');
    // "Tipo" também é papel de nome; não disputa com um "Nome" de verdade.
    if (!role || (role === 'name' && hasNome && norm(h) !== 'nome'))
      return undefined;
    return defs.find((d) => d.role === role && !taken.has(d.id));
  });
  const unmapped = byIndex.flatMap((id, i) => (id === null ? [i] : []));
  return { byIndex, unmapped };
}

/** Coluna do nome: "Nome" exato, depois "Equipamento"/"Item", depois papel. */
export function csvNameIndex(headers: readonly string[]): number {
  const keys = headers.map(norm);
  for (const wanted of ['nome', 'equipamento', 'item']) {
    const i = keys.indexOf(wanted);
    if (i !== -1) return i;
  }
  const byRole = headers.findIndex((h) => roleOfHeader(h, 'v2') === 'name');
  if (byRole !== -1) return byRole;
  const first = keys.findIndex(Boolean);
  return first === -1 ? 0 : first;
}

// ─── Categorias ────────────────────────────────────────────────────────────

export interface ICsvCategory {
  // Chave estável (ex.: `t17:espadas`).
  key: string;
  name: string;
  slug?: string;
  // Categoria fora da loja: não vale como destino existente.
  offShop?: boolean;
}

export type CategoryMatch =
  | { kind: 'exact'; category: ICsvCategory }
  | { kind: 'suggestion'; category: ICsvCategory }
  | { kind: 'ambiguous'; candidates: ICsvCategory[] }
  | { kind: 'none'; reason?: string };

/** Singulariza cada palavra (plural simples do português), sem acento. */
function canon(text: string): string {
  return norm(text)
    .split(' ')
    .map((w) =>
      w
        .replace(/oes$|aes$/, 'ao')
        .replace(/ns$/, 'm')
        .replace(/([aeiou])is$/, '$1l')
        .replace(/([rz])es$/, '$1')
        .replace(/s$/, '')
    )
    .join(' ');
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1)
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    prev = cur;
  }
  return prev[b.length];
}

const forms = (c: ICsvCategory): string[] => {
  const tail = c.key.includes(':') ? c.key.slice(c.key.indexOf(':') + 1) : '';
  return [c.key, tail, c.name, c.slug ?? '']
    .map(canon)
    .filter((s, i, all) => s !== '' && all.indexOf(s) === i);
};

/** Casa um valor da planilha com as categorias existentes. */
export function matchCategoryValue(
  value: string,
  categories: readonly ICsvCategory[]
): CategoryMatch {
  const target = canon(value);
  if (!target) return { kind: 'none' };
  const live = categories.filter((c) => !c.offShop);
  const exact = live.filter((c) => forms(c).includes(target));
  if (exact.length === 1) return { kind: 'exact', category: exact[0] };
  if (exact.length > 1) return { kind: 'ambiguous', candidates: exact };
  const off = categories.find((c) => c.offShop && forms(c).includes(target));
  if (off)
    return {
      kind: 'none',
      reason: `"${off.name}" não é uma categoria da loja; escolha outra ou crie uma nova.`,
    };

  const contains = live.filter((c) =>
    forms(c).some(
      (f) =>
        Math.min(f.length, target.length) >= 3 &&
        (f.includes(target) || target.includes(f))
    )
  );
  if (contains.length === 1)
    return { kind: 'suggestion', category: contains[0] };
  if (contains.length > 1) return { kind: 'ambiguous', candidates: contains };

  if (target.length < 4) return { kind: 'none' };
  const scored = live
    .map((c) => ({
      c,
      d: Math.min(...forms(c).map((f) => distance(f, target))),
    }))
    .filter((s) => s.d <= 2);
  if (!scored.length) return { kind: 'none' };
  const min = Math.min(...scored.map((s) => s.d));
  const best = scored.filter((s) => s.d === min).map((s) => s.c);
  return best.length === 1
    ? { kind: 'suggestion', category: best[0] }
    : { kind: 'ambiguous', candidates: best };
}

const CATEGORY_HEADERS = new Set([
  'categoria do catalogo',
  'categoria do app',
  'secao',
]);

/**
 * Coluna que diz a categoria de cada linha. "Categoria do catálogo", "do app"
 * e "Seção" valem sempre; "Categoria" só se a maioria dos valores for de
 * categorias existentes (no t17 guarda Simples/Marcial/Exótica).
 */
export function guessCategoryColumn(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  categories: readonly ICsvCategory[]
): number | null {
  const strong = headers.findIndex((h) => CATEGORY_HEADERS.has(norm(h)));
  if (strong !== -1) return strong;
  const plain = headers.findIndex((h) => norm(h) === 'categoria');
  if (plain === -1) return null;
  const values = rows.map((r) => (r[plain] ?? '').trim()).filter(Boolean);
  if (!values.length) return null;
  const hits = values.filter(
    (v) => matchCategoryValue(v, categories).kind === 'exact'
  ).length;
  return hits * 2 > values.length ? plain : null;
}
