/**
 * The game text format to and from the forum's BBCode. Pure. Only `[b]`, `[i]`,
 * `[list]` and `[*]` are read; any other tag stays as text.
 */
import {
  parse,
  parseInline,
  type IListBlock,
  type TBlock,
  type TLine,
} from './parse';

const LIST_TAG = /(\[list(?:=[^\]\n]*)?\]|\[\/list\]|\[\*\])/i;
const BOUNDARY = /^[\s\p{P}\p{S}]?$/u;
const PUNCTUATION_END = /[\p{P}\p{S}]$/u;

function fromLists(text: string): string {
  if (!/\[\*\]/.test(text)) return text;
  const stack: { ordered: boolean; count: number }[] = [];
  let out = '';
  let inItem = false;
  const newline = () => {
    out = out.replace(/[ \t]+$/, '');
    if (out && !out.endsWith('\n')) out += '\n';
  };
  const blankLine = () => {
    newline();
    if (out && !out.endsWith('\n\n')) out += '\n';
  };

  text.split(LIST_TAG).forEach((piece, i) => {
    if (i % 2 === 0) {
      if (!stack.length) {
        // Outside a list: untouched, but for the gap a tag leaves behind.
        const glued = inItem || out.endsWith('\n');
        out += glued ? piece.replace(/^\s+/, '') : piece;
        inItem = false;
        return;
      }
      const lines = piece
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      // Further lines of an item are indented so they stay in it.
      const indent = '  '.repeat(stack.length);
      out += lines.join(`\n${indent}`);
      return;
    }
    const tag = piece.toLowerCase();
    if (tag === '[*]') {
      newline();
      const list = stack[stack.length - 1];
      const indent = stack.length > 1 ? '  ' : '';
      out += `${indent}${list?.ordered ? `${(list.count += 1)}.` : '-'} `;
      inItem = true;
    } else if (tag === '[/list]') {
      if (!stack.length) {
        out += piece;
        return;
      }
      stack.pop();
      inItem = false;
      if (stack.length) newline();
      else blankLine();
    } else {
      if (stack.length) newline();
      else blankLine();
      stack.push({ ordered: tag.startsWith('[list='), count: 0 });
      inItem = false;
    }
  });
  // Items with no text would leave a lone marker.
  return out.replace(/^ *(?:-|\d+\.) *(?:\n|$)/gm, '').trim();
}

/**
 * `[b]x[/b]` → `**x**`, line by line. A tag whose marks the parser would not
 * read (emphasis inside a word) is left as it is.
 */
function fromEmphasis(text: string, tag: 'b' | 'i', mark: string): string {
  const pair = new RegExp(
    `\\[${tag}\\]((?:(?!\\[/?${tag}\\])[\\s\\S])*)\\[/${tag}\\]`,
    'gi'
  );
  return text
    .replace(new RegExp(`\\[/${tag}\\]\\[${tag}\\]`, 'gi'), '')
    .replace(pair, (whole, inner: string, at: number, full: string) => {
      const lines = inner.split('\n');
      let spaceAfter = false;
      const out: string[] = [];
      for (const [i, line] of lines.entries()) {
        const [, lead, core, trail] =
          /^(\s*(?:(?:-|\d+\.)\s+)?)(.*?)(\s*)$/.exec(line)!;
        if (!core) {
          out.push(line);
          continue;
        }
        // Four asterisks in a row are read as text.
        const stars = /^\**/.exec(core)![0].length;
        const tail = /\**$/.exec(core)![0].length;
        if (Math.max(stars, tail) + mark.length > 3) return whole;
        const prev = lead ? ' ' : i ? '\n' : (full[at - 1] ?? '');
        const next = trail
          ? ' '
          : i < lines.length - 1
            ? '\n'
            : (full[at + whole.length] ?? '');
        if (!BOUNDARY.test(prev)) return whole;
        if (!BOUNDARY.test(next)) {
          // "[b]PV:[/b]10": a space keeps the mark; inside a word, no.
          if (!PUNCTUATION_END.test(core)) return whole;
          spaceAfter = true;
        }
        out.push(`${lead}${mark}${core}${mark}${trail}`);
      }
      return out.join('\n') + (spaceAfter ? ' ' : '');
    });
}

export function fromBbcode(text: string): string {
  let out = text;
  // Until stable: unwrapping one tag can expose another.
  for (let pass = 0; pass < 5; pass += 1) {
    const next = fromEmphasis(
      fromEmphasis(fromLists(out), 'i', '*'),
      'b',
      '**'
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

function inline(line: TLine): string {
  let out = '';
  let bold = false;
  let italic = false;
  for (const part of line) {
    if (italic && (!part.italic || bold !== !!part.bold)) {
      out += '[/i]';
      italic = false;
    }
    if (bold && !part.bold) {
      out += '[/b]';
      bold = false;
    }
    if (part.bold && !bold) {
      out += '[b]';
      bold = true;
    }
    if (part.italic && !italic) {
      out += '[i]';
      italic = true;
    }
    out += part.text;
  }
  return out + (italic ? '[/i]' : '') + (bold ? '[/b]' : '');
}

function list(block: IListBlock): string {
  // `[list=1]` always counts from 1: other numberings are written out.
  const counted =
    block.ordered &&
    (block.start ?? 1) === 1 &&
    block.items.every((item) => item.value === undefined);
  const written = block.ordered && !counted;
  let number = block.start ?? 1;
  const items = block.items.map((item) => {
    number = item.value ?? number;
    const box =
      item.checked === undefined ? '' : item.checked ? '[x] ' : '[ ] ';
    const body = `${box}${item.lines.map(inline).join('\n')}`;
    const subs = (item.sublists ?? []).map((sub) => `\n${list(sub)}`).join('');
    const marker = written ? `${number}. ` : '[*]';
    number += 1;
    return `${marker}${body}${subs}`;
  });
  if (written) return items.join('\n');
  return `[list${counted ? '=1' : ''}]\n${items.join('\n')}\n[/list]`;
}

export interface IBbcodeTable {
  head: readonly string[];
  rows: readonly (readonly string[])[];
}

function table(head: string[], rows: string[][]): string {
  const row = (cells: string[], tag: 'th' | 'td') =>
    `[tr]${cells.map((c) => `[${tag}]${c}[/${tag}]`).join('')}[/tr]`;
  const lines = [
    ...(head.length ? [row(head, 'th')] : []),
    ...rows.map((cells) => row(cells, 'td')),
  ];
  return `[table]\n${lines.join('\n')}\n[/table]`;
}

/** `tables` are the registered ones, placed by `[[tabela:N]]` or at the end. */
export function toBbcode(
  text: string,
  tables: readonly IBbcodeTable[] = []
): string {
  const cell = (value: string) => inline(parseInline(value));
  const block = (b: TBlock): string => {
    switch (b.type) {
      case 'p':
        return b.lines.map(inline).join('\n');
      case 'h2':
      case 'h3':
        return inline(b.inline.map((part) => ({ ...part, bold: true })));
      case 'list':
        return list(b);
      case 'table':
        return table(
          b.head.map(inline),
          b.rows.map((r) => r.map(inline))
        );
      case 'tableRef': {
        const found = tables[b.index];
        return found
          ? table(
              found.head.map(cell),
              found.rows.map((r) => r.map(cell))
            )
          : '';
      }
    }
  };
  return parse(text, tables.length).map(block).filter(Boolean).join('\n\n');
}
