/**
 * The text of classes, archetypes, abilities and spells as blocks. Pure. Only
 * what carries a mark is formatted; anything else comes out exactly as written.
 * The renderer builds elements from this: HTML is never interpreted.
 */
import { looseTables, readRow } from '../classKitEdits/tables';

export interface IInline {
  text: string;
  bold?: true;
  italic?: true;
  code?: true;
  /** Only on links; `text` is the address. */
  href?: string;
}

/** A line of a block; emphasis never crosses lines. */
export type TLine = IInline[];

export interface IListItem {
  lines: TLine[];
  /** Present on `[ ]` / `[x]` items only. */
  checked?: boolean;
  /** Written number that breaks the sequence (`<li value>`). */
  value?: number;
  /** One level only: the items in here never have their own. */
  sublists?: IListBlock[];
}

export interface IListBlock {
  type: 'list';
  ordered: boolean;
  /** First written number of an ordered list. */
  start?: number;
  items: IListItem[];
}

export interface ITableBlock {
  type: 'table';
  head: TLine[];
  rows: TLine[][];
}

export type TBlock =
  | { type: 'p'; lines: TLine[] }
  | { type: 'h2' | 'h3'; inline: TLine }
  | IListBlock
  | ITableBlock
  /** A table registered on the ability; `index` may not exist. */
  | { type: 'tableRef'; index: number };

const ATOM = /(?<!`)`([^`]+)`(?!`)|(https?:\/\/[^\s<>`]+)|(\*+)/g;
const BOUNDARY = /^[\s\p{P}\p{S}]?$/u;
const SPACE = /^\s?$/;
const TRAILING = /[.,;:!?'"*»”’…\]}]$/;

function trimUrl(url: string): string {
  let out = url;
  for (;;) {
    const unopened =
      out.endsWith(')') && out.split(')').length > out.split('(').length;
    if (!unopened && !TRAILING.test(out)) return out;
    out = out.slice(0, -1);
  }
}

type TToken =
  | { kind: 'text' | 'code' | 'link'; text: string }
  | {
      kind: 'mark';
      text: '*' | '**';
      opens: boolean;
      closes: boolean;
      matched?: boolean;
    };

function tokenize(line: string): TToken[] {
  const tokens: TToken[] = [];
  const re = new RegExp(ATOM);
  let last = 0;
  const plain = (end: number) => {
    if (end > last) {
      tokens.push({ kind: 'text', text: line.slice(last, end) });
    }
  };
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const [whole, code, url, stars] = m;
    let end = m.index + whole.length;
    if (url) {
      const href = trimUrl(url);
      end = m.index + href.length;
      re.lastIndex = end;
      // A bare "https://" is not an address.
      if (!/^https?:\/\/./.test(href)) continue;
      plain(m.index);
      tokens.push({ kind: 'link', text: href });
    } else if (code !== undefined) {
      plain(m.index);
      tokens.push({ kind: 'code', text: code });
    } else {
      if (stars.length > 3) continue;
      plain(m.index);
      const prev = line[m.index - 1] ?? '';
      const next = line[end] ?? '';
      const opens = BOUNDARY.test(prev) && !SPACE.test(next);
      const closes = BOUNDARY.test(next) && !SPACE.test(prev);
      const marks: ('*' | '**')[] =
        stars.length === 3 ? ['**', '*'] : [stars as '*' | '**'];
      for (const text of marks) {
        tokens.push({ kind: 'mark', text, opens, closes });
      }
    }
    last = end;
  }
  plain(line.length);
  return tokens;
}

function pairMarks(tokens: TToken[]): void {
  const open: number[] = [];
  const markAt = (i: number) => tokens[i] as Extract<TToken, { kind: 'mark' }>;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== 'mark') continue;
    // In a closing "***" the mark on top of the stack closes first.
    const after = tokens[i + 1];
    const top = open.length ? markAt(open[open.length - 1]).text : null;
    if (
      token.closes &&
      after?.kind === 'mark' &&
      top === after.text &&
      top !== token.text
    ) {
      tokens[i] = after;
      tokens[i + 1] = token;
    }
    const mark = markAt(i);
    let at = -1;
    if (mark.closes) {
      for (let j = open.length - 1; j >= 0 && at < 0; j -= 1) {
        if (markAt(open[j]).text === mark.text) at = j;
      }
    }
    if (at >= 0) {
      markAt(open[at]).matched = true;
      mark.matched = true;
      // Openers left above the pair never close: they stay as text.
      open.length = at;
    } else if (mark.opens) {
      open.push(i);
    }
  }
}

export function parseInline(line: string): TLine {
  const tokens = tokenize(line);
  pairMarks(tokens);
  const out: TLine = [];
  let bold = false;
  let italic = false;
  for (const token of tokens) {
    if (token.kind === 'mark' && token.matched) {
      if (token.text === '**') bold = !bold;
      else italic = !italic;
      continue;
    }
    const piece: IInline = {
      text: token.text,
      ...(bold ? { bold: true as const } : {}),
      ...(italic ? { italic: true as const } : {}),
      ...(token.kind === 'code' ? { code: true as const } : {}),
      ...(token.kind === 'link' ? { href: token.text } : {}),
    };
    const prev = out[out.length - 1];
    const joins =
      prev &&
      !prev.code &&
      !prev.href &&
      !piece.code &&
      !piece.href &&
      prev.bold === piece.bold &&
      prev.italic === piece.italic;
    if (joins) prev.text += piece.text;
    else out.push(piece);
  }
  return out;
}

const ITEM = /^( *)(-{1,4}|[•·*]|\d{1,3}[.)])\s+(\S.*)$/;
const CHECKBOX = /^\[([ xX])\]\s+(\S.*)$/;
const HEADING = /^\s*(##|###)\s+(\S.*)$/;
const RULE_CELL = /^:?-{3,}:?$/;

const isRule = (line: string | undefined) =>
  !!line && line.includes('|') && readRow(line).every((c) => RULE_CELL.test(c));

/** Short rows are padded; the excess of a long one stays in the last cell. */
function fitRow(line: string, width: number): TLine[] {
  const cells = readRow(line);
  // "| a | b" without the closing pipe.
  if (cells.length > width && !cells[0] && line.trim().startsWith('|')) {
    cells.shift();
  }
  while (cells.length > width && !cells[cells.length - 1]) cells.pop();
  if (cells.length > width) {
    cells.push(cells.splice(width - 1).join(' | '));
  }
  while (cells.length < width) cells.push('');
  return cells.map(parseInline);
}

interface IOpenList {
  list: IListBlock;
  indent: number;
  /** Number the next item of an ordered list would take. */
  next: number;
  item: IListItem;
  itemIndent: number;
  /** Open sublist of `item`. */
  sub?: { list: IListBlock; next: number };
}

function addItem(
  target: { list: IListBlock; next: number },
  marker: string,
  content: string
): IListItem {
  const box = CHECKBOX.exec(content);
  const item: IListItem = {
    lines: [parseInline(box ? box[2] : content)],
    ...(box ? { checked: box[1] !== ' ' } : {}),
  };
  if (target.list.ordered) {
    const written = parseInt(marker, 10);
    if (!target.list.items.length) target.list.start = written;
    else if (written !== target.next) item.value = written;
    target.next = written + 1;
  }
  target.list.items.push(item);
  return item;
}

const newList = (ordered: boolean): IListBlock => ({
  type: 'list',
  ordered,
  items: [],
});

function parseChunk(text: string, blocks: TBlock[]): void {
  const lines = text.split('\n');
  let para: TLine[] = [];
  let open = null as IOpenList | null;
  let afterBlank = false;

  const flush = () => {
    if (para.length) blocks.push({ type: 'p', lines: para });
    para = [];
  };
  const close = () => {
    flush();
    open = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) {
      flush();
      afterBlank = true;
      continue;
    }
    const indent = line.length - line.trimStart().length;
    const found = ITEM.exec(line);

    if (found) {
      flush();
      const [, , marker, content] = found;
      const ordered = /^\d/.test(marker);
      const body = content.trimEnd();
      const current: IOpenList | null = open;
      const nested =
        !!current && (indent >= current.indent + 2 || /^--/.test(marker));
      if (current && nested) {
        if (!current.sub || current.sub.list.ordered !== ordered) {
          current.sub = { list: newList(ordered), next: 1 };
          (current.item.sublists ??= []).push(current.sub.list);
        }
        addItem(current.sub, marker, body);
        current.itemIndent = indent;
      } else {
        const same: IOpenList | null =
          current?.list.ordered === ordered ? current : null;
        const target: { list: IListBlock; next: number } = same ?? {
          list: newList(ordered),
          next: 1,
        };
        if (!same) blocks.push(target.list);
        const item = addItem(target, marker, body);
        open = {
          list: target.list,
          next: target.next,
          indent: same ? same.indent : indent,
          item,
          itemIndent: indent,
        };
      }
    } else if (open && !afterBlank && indent > open.itemIndent) {
      const item = open.sub
        ? open.sub.list.items[open.sub.list.items.length - 1]
        : open.item;
      item.lines.push(parseInline(line.trim()));
    } else if (line.includes('|') && isRule(lines[i + 1])) {
      close();
      const head = readRow(line).map(parseInline);
      const rows: TLine[][] = [];
      // A table opened by "|" only takes rows that open with it too, so a
      // sentence with a "|" right below is not swallowed.
      const piped = line.trimStart().startsWith('|');
      const isRow = (row: string) =>
        piped ? row.trimStart().startsWith('|') : row.includes('|');
      for (i += 2; i < lines.length && isRow(lines[i]); i += 1) {
        rows.push(fitRow(lines[i], head.length));
      }
      i -= 1;
      blocks.push({ type: 'table', head, rows });
    } else {
      const heading = HEADING.exec(line);
      if (heading) {
        close();
        blocks.push({
          type: heading[1] === '##' ? 'h2' : 'h3',
          inline: parseInline(heading[2].trimEnd()),
        });
      } else {
        open = null;
        para.push(parseInline(line.trim()));
      }
    }
    afterBlank = false;
  }
  flush();
}

/**
 * `tableCount` is how many tables the ability has registered; those that no
 * `[[tabela:N]]` places are referenced at the end.
 */
export function parse(text: string, tableCount = 0): TBlock[] {
  const source = text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
  const blocks: TBlock[] = [];
  source.split(/\[\[tabela:(\d+)\]\]/g).forEach((part, i) => {
    if (i % 2) blocks.push({ type: 'tableRef', index: Number(part) });
    else parseChunk(part, blocks);
  });
  for (const index of looseTables(source, tableCount)) {
    blocks.push({ type: 'tableRef', index });
  }
  return blocks;
}
