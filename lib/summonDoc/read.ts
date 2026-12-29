/**
 * The document as headed sections of paragraphs, lists, tables and quotes.
 * Only the markdown marks are taken out; the words stay as written.
 */
import { splitRow } from '../raceDoc/markdown';
import { clean, fold, MAX_LINE_CHARS, sanitizeDoc } from '../raceDoc/text';
import { SUMMON_DOC_LIMITS } from './types';
import type { TReport } from './warnings';

export type TBlock =
  | { t: 'p'; text: string }
  | { t: 'list'; items: string[] }
  | { t: 'quote'; text: string }
  /** `aligned` = the line under the head is the "|---|" one. */
  | { t: 'table'; head: string[]; rows: string[][]; aligned: boolean };

export interface ISection {
  level: number;
  /** As written, without the markdown marks. */
  title: string;
  /** Without the numbering and the catalog code. */
  name: string;
  /** `name` folded, for matching. */
  key: string;
  /** Headings above this one, outermost first. */
  parents: ISection[];
  blocks: TBlock[];
}

/** A pipe written inside a cell, out of the way while the row is split. */
const PIPE = '\u0001';
const ESCAPED = /\\([\\`*_{}[\]()#+\-.!>~|×÷=<])/g;

/** What may stand before an opening underscore and after a closing one. */
const BEFORE_MARK = /[\s(["“'—–*]/;
const AFTER_MARK = /[\s)\]"”'.,;:!?—–*]/;

/**
 * `_x_` and `__x__` become the asterisk marks, which `clean` takes out.
 * Underscores inside a word, an identifier or an address stay. Linear.
 */
function starred(text: string, mark: '_' | '__'): string {
  if (!text.includes(mark)) return text;
  const size = mark.length;
  const inside = (c: string | undefined) => !!c && !/[\s_\\]/.test(c);
  const openers: number[] = [];
  const closers: number[] = [];
  for (let i = text.indexOf(mark); i !== -1; i = text.indexOf(mark, i + 1)) {
    const prev = text[i - 1];
    const next = text[i + size];
    if ((!prev || BEFORE_MARK.test(prev)) && inside(next)) openers.push(i);
    if (inside(prev) && (!next || AFTER_MARK.test(next))) closers.push(i);
  }
  const star = '*'.repeat(size);
  let out = '';
  let last = 0;
  let c = 0;
  for (const open of openers) {
    if (open < last) continue;
    while (c < closers.length && closers[c] <= open + size) c += 1;
    if (c >= closers.length) break;
    const close = closers[c];
    out +=
      text.slice(last, open) + star + text.slice(open + size, close) + star;
    last = close + size;
  }
  return out + text.slice(last);
}

const unmarked = (text: string) =>
  starred(starred(text.replace(/`/g, ''), '__'), '_');

const plain = (text: string) =>
  clean(unmarked(text)).replace(ESCAPED, '$1').split(PIPE).join('|');

const cellsOf = (line: string) =>
  splitRow(unmarked(line).split('\\|').join(PIPE)).map((cell) =>
    cell.replace(ESCAPED, '$1').split(PIPE).join('|')
  );

const ALIGN = /^:?-+:?$/;
const LINK_ADDRESS = /\]\(([^()[\]\s]{1,2000})\)/g;
const NUMBERING = /^\d{1,3}(?:\.\d{1,3})*[.)]?\s+/;
const CODE = /^[A-Z0-9]{2,}(?:-[A-Z0-9]+)+\s*[—–:|-]\s*/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const ITEM = /^(?:[-+*]|\d{1,3}[.)])\s+/;

export function readSections(markdown: string, report: TReport): ISection[] {
  // Decomposed accents would not match the labels nor the stored names.
  const { text, tags, longLines, unclosedComment } = sanitizeDoc(
    markdown.replace(/^\uFEFF/, '').normalize('NFC')
  );
  if (unclosedComment) {
    report.add(
      'Documento',
      'Há um comentário "<!--" sem fechamento: dali em diante nada foi lido.',
      `linha ${unclosedComment}`
    );
  }
  if (tags) {
    report.add(
      'Documento',
      `${tags} marcação(ões) HTML foram retiradas do texto.`
    );
  }
  // Only the words of a link are kept.
  for (const [, address] of text.matchAll(LINK_ADDRESS)) {
    report.add(
      'Documento',
      'Endereços de links não são guardados, só o texto deles.',
      address
    );
  }
  const skipped = new Set(longLines);
  if (skipped.size) {
    report.add(
      'Documento',
      `Linhas com mais de ${MAX_LINE_CHARS} caracteres não foram lidas.`,
      `linhas ${longLines.join(', ')}`
    );
  }

  const root: ISection = {
    level: 0,
    title: 'Início do documento',
    name: '',
    key: '',
    parents: [],
    blocks: [],
  };
  const sections = [root];
  let current = root;
  let stack: ISection[] = [];
  let lines: string[] = [];
  let kind: TBlock['t'] | null = null;

  const flush = () => {
    if (!lines.length) return;
    if (kind === 'table') {
      const rows = lines.map(cellsOf);
      const isAlign = (cells: string[]) => cells.every((c) => ALIGN.test(c));
      const [head = [], ...body] = rows.filter((cells) => !isAlign(cells));
      const aligned = !!rows[1] && isAlign(rows[1]);
      current.blocks.push({ t: 'table', head, rows: body, aligned });
    } else if (kind === 'list') {
      current.blocks.push({ t: 'list', items: lines.map(plain) });
    } else if (kind === 'quote') {
      current.blocks.push({ t: 'quote', text: plain(lines.join(' ')) });
    } else {
      current.blocks.push({ t: 'p', text: plain(lines.join(' ')) });
    }
    lines = [];
  };

  const push = (next: TBlock['t'], line: string) => {
    if (kind !== next) flush();
    kind = next;
    lines.push(line);
  };

  text.split('\n').forEach((raw, index) => {
    if (skipped.has(index + 1)) return flush();
    const line = raw.trim();
    const heading = HEADING.exec(line);
    if (!line || RULE.test(line)) {
      flush();
    } else if (heading) {
      flush();
      const level = heading[1].length;
      const title = plain(heading[2]).slice(0, 200);
      const name = title.replace(NUMBERING, '').replace(CODE, '').trim();
      stack = stack.filter((s) => s.level < level);
      current = {
        level,
        title,
        name,
        key: fold(name),
        parents: [...stack],
        blocks: [],
      };
      stack.push(current);
      sections.push(current);
    } else if (line.startsWith('|')) {
      if (line.length > SUMMON_DOC_LIMITS.cell * 4) {
        report.add(
          current.title,
          'Linha de tabela longa demais, não lida.',
          line
        );
        return;
      }
      push('table', line);
    } else if (line.startsWith('>')) {
      push('quote', line.replace(/^>+\s*/, ''));
    } else if (ITEM.test(line)) {
      // Each list line is its own item.
      if (kind !== 'list') flush();
      kind = 'list';
      lines.push(line.replace(ITEM, ''));
    } else if (kind === 'list' && /^\s/.test(raw)) {
      lines[lines.length - 1] += ` ${line}`;
    } else {
      push('p', line);
    }
  });
  flush();
  return sections;
}
