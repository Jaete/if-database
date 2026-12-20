/**
 * Parser de BBCode no formato de categorias/lojas do fórum (título, capa,
 * descrição, tabela `[table]` com `[tr]`/`[td]`/`[th]` e notas em `[list]`).
 * Puro (sem I/O, sem banco): roda no cliente e no servidor.
 * `npm run test:item-bbcode`.
 */

import { isImageUrl } from './imageUrl';
import { norm } from './itemColumns';
import {
  CSV_MAX_BYTES,
  CSV_MAX_CELL,
  CSV_MAX_COLUMNS,
  CSV_MAX_HEADER,
  CSV_MAX_ROWS,
  type CsvGrid,
} from './itemCsv';

export const BBCODE_MAX_BYTES = CSV_MAX_BYTES;
export const BBCODE_MAX_TITLE = 80;

export interface IBbcodeCell {
  text: string;
  /** URL válida extraída de `[img]...[/img]` na célula. */
  img?: string;
}

export interface IBbcodeTable {
  /** Título opcional detectado logo antes desta tabela (útil com várias tabelas). */
  title?: string;
  headers: string[];
  rows: IBbcodeCell[][];
}

export interface IBbcodeParseResult {
  title: string;
  banner: string | null;
  description: string;
  notes: string[];
  tables: IBbcodeTable[];
  warnings: string[];
  error?: string;
}

// ─── Limpeza de texto e tags ───────────────────────────────────────────────

/** Remove BOM e caracteres de controle (exceto \t, \n e \r). */
function stripControls(text: string): string {
  const noBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let out = '';
  for (let i = 0; i < noBom.length; i += 1) {
    const c = noBom.charCodeAt(i);
    const control = (c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 127;
    if (!control) out += noBom[i];
  }
  return out;
}

const IMG_TAG_RE =
  /\[img(?:\([^\]\r\n]*\)|=[^\]\r\n]*|\s+[^\]\r\n]*)?\]([\s\S]*?)\[\/img\]/gi;
const TABLE_RE =
  /\[table(?:\s+[^\]\r\n]*|=[^\]\r\n]*)?\]([\s\S]*?)\[\/table\]/gi;
const ROW_RE = /\[tr(?:\s+[^\]\r\n]*|=[^\]\r\n]*)?\]([\s\S]*?)\[\/tr\]/gi;
const CELL_RE = /\[(td|th)(?:\s+[^\]\r\n]*|=[^\]\r\n]*)?\]([\s\S]*?)\[\/\1\]/gi;
const LIST_RE = /\[list(?:\s+[^\]\r\n]*|=[^\]\r\n]*)?\]([\s\S]*?)\[\/list\]/gi;

/** Remove tags BBCode de formatação, preservando o texto interno. */
export function stripBbcodeTags(input: string): string {
  return (
    input
      // Quebras e separadores explícitos.
      .replace(/\[br\s*\/?\]/gi, ' ')
      .replace(/\[hr\s*\/?\]/gi, '\n')
      // Links com rótulo preservam o texto; [url]link[/url] preserva o link.
      .replace(/\[url=[^\]\r\n]*\]([\s\S]*?)\[\/url\]/gi, '$1')
      .replace(/\[url\]([\s\S]*?)\[\/url\]/gi, '$1')
      // Remove qualquer tag BBCode de abertura/fechamento conhecida.
      .replace(
        /\[\/?(?:b|i|u|s|strike|del|sub|sup|size|color|colour|font|align|center|left|right|justify|highlight|bgcolor|quote|code|spoiler|hide|scroll|fade|flipv|fliph|blur|shadow|glow|li|ul|ol|list|table|tr|td|th|img|url|email|media|youtube|flash)(?:[=\s(][^\]\r\n]*)?\]/gi,
        ''
      )
  );
}

const collapseInline = (text: string): string =>
  text.replace(/\s+/g, ' ').trim();

/** Limpa um bloco de múltiplas linhas, mantendo quebras de parágrafo. */
function cleanMultiline(text: string): string {
  return stripBbcodeTags(text)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .reduce<string[]>((acc, line) => {
      if (line === '') {
        if (acc.length > 0 && acc[acc.length - 1] !== '') acc.push('');
      } else {
        acc.push(line);
      }
      return acc;
    }, [])
    .join('\n')
    .trim();
}

// ─── Seções antes/depois da tabela ─────────────────────────────────────────

function parsePre(
  rawPre: string,
  warnings: string[]
): { title: string; banner: string | null; description: string } {
  let banner: string | null = null;
  let working = rawPre;

  // Extrai a primeira imagem como capa (banner).
  working = working.replace(IMG_TAG_RE, (full, inner: string) => {
    const url = inner.trim();
    if (!url) return '';
    if (banner !== null) return full;
    if (isImageUrl(url)) {
      banner = url;
    } else {
      warnings.push(
        `A imagem de capa "${url}" não é um link válido (http/https) e foi ignorada.`
      );
    }
    return '';
  });

  // Tenta achar o título em [size=...][b]...[/b][/size], [b][size=...]...[/size][/b] ou [size=...]...[/size].
  let title = '';
  const sizeBoldMatch = working.match(
    /\[size=[^\]\r\n]*\]\s*\[b\]([\s\S]*?)\[\/b\]\s*\[\/size\]/i
  );
  const boldSizeMatch = working.match(
    /\[b\]\s*\[size=[^\]\r\n]*\]([\s\S]*?)\[\/size\]\s*\[\/b\]/i
  );
  const sizeMatch = working.match(/\[size=[^\]\r\n]*\]([\s\S]*?)\[\/size\]/i);
  const centerLineMatch = working.match(/\[center\]([\s\S]*?)\[\/center\]/i);

  const chosen = sizeBoldMatch ?? boldSizeMatch ?? sizeMatch;
  if (chosen) {
    title = collapseInline(stripBbcodeTags(chosen[1]));
    working = working.replace(chosen[0], '');
  } else if (centerLineMatch) {
    const lines = stripBbcodeTags(centerLineMatch[1])
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      title = collapseInline(lines[0]);
      // Remove só a primeira linha do bloco [center], preservando eventual descrição abaixo.
      const remaining = lines.slice(1).join('\n');
      working = working.replace(centerLineMatch[0], remaining);
    }
  }

  if (title.length > BBCODE_MAX_TITLE) {
    warnings.push(
      `O título "${title.slice(0, 40)}…" passou de ${BBCODE_MAX_TITLE} caracteres e foi cortado.`
    );
    title = title.slice(0, BBCODE_MAX_TITLE).trim();
  }

  // O que sobrar (sem imagens de capa extras e sem tags) vira descrição.
  const description = cleanMultiline(working.replace(IMG_TAG_RE, ''));
  return { title, banner, description };
}

function parseListBlock(body: string): string[] {
  const trimmed = body.trim();
  if (!trimmed) return [];

  // Formato Forumotion (`[]item`), BBCode padrão (`[*]item`) ou `[li]item[/li]`.
  if (/\[li(?:\s+[^\]\r\n]*)?\]/i.test(trimmed)) {
    const items: string[] = [];
    const re = /\[li(?:\s+[^\]\r\n]*)?\]([\s\S]*?)\[\/li\]/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(trimmed)) !== null) {
      const text = collapseInline(stripBbcodeTags(m[1]));
      if (text) items.push(text);
    }
    return items;
  }

  const parts = trimmed.split(/\[\s*\*?\s*\]/);
  return parts
    .map((p) => collapseInline(stripBbcodeTags(p)))
    .filter((p) => p.length > 0);
}

function parsePost(rawPost: string): string[] {
  const notes: string[] = [];
  let lastIndex = 0;
  LIST_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  const pushProse = (segment: string, beforeList: boolean) => {
    const lines = cleanMultiline(segment)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    lines.forEach((line, idx) => {
      // Cabeçalho curto terminando em ":" logo antes de uma [list] (ex.: "Regras de utilização:").
      if (beforeList && idx === lines.length - 1 && /:$/.test(line)) return;
      notes.push(line);
    });
  };

  while ((m = LIST_RE.exec(rawPost)) !== null) {
    pushProse(rawPost.slice(lastIndex, m.index), true);
    notes.push(...parseListBlock(m[1]));
    lastIndex = LIST_RE.lastIndex;
  }
  pushProse(rawPost.slice(lastIndex), false);
  return notes;
}

// ─── Tabela ────────────────────────────────────────────────────────────────

function parseCell(
  rawCell: string,
  rowLabel: string,
  warnings: string[]
): IBbcodeCell {
  let img: string | undefined;
  const withoutImg = rawCell.replace(IMG_TAG_RE, (full, inner: string) => {
    const url = inner.trim();
    if (!url) return '';
    if (img !== undefined) return '';
    if (isImageUrl(url)) {
      img = url;
    } else {
      warnings.push(
        `${rowLabel}: a imagem "${url}" não é um link válido (http/https) e foi ignorada.`
      );
    }
    return '';
  });
  const text = collapseInline(stripBbcodeTags(withoutImg));
  if (text.length > CSV_MAX_CELL) {
    warnings.push(
      `${rowLabel}: uma célula passou de ${CSV_MAX_CELL} caracteres e foi cortada.`
    );
    return { text: text.slice(0, CSV_MAX_CELL), ...(img ? { img } : {}) };
  }
  return img ? { text, img } : { text };
}

function parseTable(
  body: string,
  tableIndex: number,
  warnings: string[]
): IBbcodeTable | { error: string } {
  const rawRows: string[][] = [];
  ROW_RE.lastIndex = 0;
  let rm: RegExpExecArray | null;
  while ((rm = ROW_RE.exec(body)) !== null) {
    const cells: string[] = [];
    CELL_RE.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = CELL_RE.exec(rm[1])) !== null) {
      cells.push(cm[2]);
    }
    if (cells.length > 0) rawRows.push(cells);
  }

  if (rawRows.length === 0) {
    return {
      error: `A tabela ${tableIndex + 1} não tem nenhuma linha ([tr]/[td]).`,
    };
  }
  if (rawRows.length < 2) {
    return {
      error: `A tabela ${tableIndex + 1} só tem o cabeçalho, sem nenhum item.`,
    };
  }

  const headers = rawRows[0].map((raw) => collapseInline(stripBbcodeTags(raw)));
  if (headers.length > CSV_MAX_COLUMNS) {
    return {
      error: `A tabela tem ${headers.length} colunas; o máximo é ${CSV_MAX_COLUMNS}.`,
    };
  }
  const longHeader = headers.find((h) => h.length > CSV_MAX_HEADER);
  if (longHeader) {
    return {
      error: `O cabeçalho "${longHeader.slice(0, 30)}…" passa de ${CSV_MAX_HEADER} caracteres.`,
    };
  }

  const width = headers.length;
  const dataRows = rawRows.slice(1);
  if (dataRows.length > CSV_MAX_ROWS) {
    return {
      error: `A tabela tem ${dataRows.length} linhas; o máximo é ${CSV_MAX_ROWS}.`,
    };
  }

  const rows: IBbcodeCell[][] = [];
  for (let i = 0; i < dataRows.length; i += 1) {
    const raw = dataRows[i];
    const lineNum = i + 2;
    if (raw.length !== width) {
      warnings.push(
        `Linha ${lineNum} da tabela: tinha ${raw.length} ${raw.length === 1 ? 'célula' : 'células'}, esperado ${width}.`
      );
    }
    const parsed: IBbcodeCell[] = [];
    for (let c = 0; c < width; c += 1) {
      const colName = headers[c] || `coluna ${c + 1}`;
      const label = `Linha ${lineNum} (${colName})`;
      parsed.push(
        c < raw.length ? parseCell(raw[c], label, warnings) : { text: '' }
      );
    }
    if (parsed.every((cell) => !cell.text && !cell.img)) continue;
    rows.push(parsed);
  }

  if (rows.length === 0) {
    return {
      error: `A tabela ${tableIndex + 1} não tem nenhuma linha preenchida.`,
    };
  }
  return { headers, rows };
}

// ─── API pública ───────────────────────────────────────────────────────────

/** Tenta extrair um título curto do trecho logo antes de uma tabela adicional. */
function extractTableTitle(segment: string): string {
  const withoutImg = segment.replace(IMG_TAG_RE, '');
  const sizeBold = withoutImg.match(
    /\[size=[^\]\r\n]*\]\s*\[b\]([\s\S]*?)\[\/b\]\s*\[\/size\]/i
  );
  const boldSize = withoutImg.match(
    /\[b\]\s*\[size=[^\]\r\n]*\]([\s\S]*?)\[\/size\]\s*\[\/b\]/i
  );
  const boldLine = withoutImg.match(
    /\[b\]([^\]\r\n]+)\[\/b\](?![^\r\n]*\[b\])/i
  );
  const raw = (sizeBold ?? boldSize ?? boldLine)?.[1];
  if (raw) {
    const cleaned = collapseInline(stripBbcodeTags(raw)).replace(/:$/, '');
    if (cleaned) return cleaned.slice(0, BBCODE_MAX_TITLE).trim();
  }
  const lines = cleanMultiline(withoutImg)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1];
  if (last && last.length <= BBCODE_MAX_TITLE) return last.replace(/:$/, '');
  return '';
}

/** Lê um post BBCode completo: título, capa, descrição, tabela(s) e notas. */
export function parseBbcode(raw: string): IBbcodeParseResult {
  const empty: IBbcodeParseResult = {
    title: '',
    banner: null,
    description: '',
    notes: [],
    tables: [],
    warnings: [],
  };

  const cleaned = stripControls(raw ?? '').replace(/\r\n?/g, '\n');
  if (cleaned.trim() === '') {
    return { ...empty, error: 'Cole o BBCode da categoria para começar.' };
  }
  if (new TextEncoder().encode(cleaned).length > BBCODE_MAX_BYTES) {
    return { ...empty, error: 'O texto BBCode passa de 1 MB.' };
  }

  const warnings: string[] = [];
  const matches: { start: number; end: number; body: string }[] = [];
  TABLE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TABLE_RE.exec(cleaned)) !== null) {
    matches.push({ start: m.index, end: TABLE_RE.lastIndex, body: m[1] });
  }

  if (matches.length === 0) {
    return {
      ...empty,
      error: 'Não encontrei nenhuma tabela [table]...[/table] no BBCode.',
    };
  }

  const pre = parsePre(cleaned.slice(0, matches[0].start), warnings);
  const post = parsePost(cleaned.slice(matches[matches.length - 1].end));

  const tables: IBbcodeTable[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const table = parseTable(matches[i].body, i, warnings);
    if ('error' in table) {
      if (matches.length === 1) {
        return { ...empty, ...pre, notes: post, warnings, error: table.error };
      }
      warnings.push(table.error);
      continue;
    }
    const localTitle =
      i === 0
        ? pre.title
        : extractTableTitle(
            cleaned.slice(matches[i - 1].end, matches[i].start)
          );
    tables.push(localTitle ? { ...table, title: localTitle } : table);
  }

  if (tables.length === 0) {
    return {
      ...empty,
      ...pre,
      notes: post,
      warnings,
      error: 'Nenhuma tabela válida encontrada no BBCode.',
    };
  }

  return {
    title: pre.title,
    banner: pre.banner,
    description: pre.description,
    notes: post,
    tables,
    warnings,
  };
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Valor textual de uma célula para grade/CSV (preserva URL de imagem). */
export const bbcodeCellText = (cell: IBbcodeCell): string =>
  cell.text || cell.img || '';

/** Converte uma tabela BBCode para grid `[headers, ...rows]`. */
export function bbcodeTableToGrid(table: IBbcodeTable): CsvGrid {
  return [
    table.headers.map((h) => h),
    ...table.rows.map((row) => row.map(bbcodeCellText)),
  ];
}

/**
 * Une várias tabelas BBCode em uma só, combinando cabeçalhos (sem duplicar por
 * `norm`) e preenchendo com vazio as células ausentes em cada linha.
 */
export function mergeBbcodeTables(
  tables: readonly IBbcodeTable[]
): IBbcodeTable | { error: string } {
  if (tables.length === 0) {
    return { error: 'Selecione pelo menos uma tabela.' };
  }
  if (tables.length === 1) return tables[0];

  const headers: string[] = [];
  const indexByKey = new Map<string, number>();
  for (const table of tables) {
    for (const h of table.headers) {
      const key = norm(h);
      if (!indexByKey.has(key)) {
        indexByKey.set(key, headers.length);
        headers.push(h);
      }
    }
  }
  if (headers.length > CSV_MAX_COLUMNS) {
    return {
      error: `Ao juntar as tabelas ficam ${headers.length} colunas; o máximo é ${CSV_MAX_COLUMNS}.`,
    };
  }

  const rows: IBbcodeCell[][] = [];
  for (const table of tables) {
    const map = table.headers.map((h) => indexByKey.get(norm(h)) ?? -1);
    for (const row of table.rows) {
      const merged: IBbcodeCell[] = headers.map(() => ({ text: '' }));
      row.forEach((cell, i) => {
        const at = map[i];
        if (at >= 0) merged[at] = cell;
      });
      rows.push(merged);
    }
  }
  if (rows.length > CSV_MAX_ROWS) {
    return {
      error: `Ao juntar as tabelas ficam ${rows.length} linhas; o máximo é ${CSV_MAX_ROWS}.`,
    };
  }

  const firstTitle = tables[0].title;
  return {
    ...(firstTitle ? { title: firstTitle } : {}),
    headers,
    rows,
  };
}

/** Converte uma tabela BBCode para CSV (`;`), pronto para o importador. */
export function bbcodeTableToCsv(table: IBbcodeTable): string {
  return bbcodeTableToGrid(table)
    .map((row) => row.map(escapeCsvCell).join(';'))
    .join('\n');
}
