/**
 * What the toolbar and the paste handler of the text field do. Pure: each
 * action is one replacement of a range, so the browser can undo it.
 */
import { normalize } from './normalize';

export interface ITextEdit {
  from: number;
  to: number;
  insert: string;
  /** Selection to leave afterwards. */
  select: [number, number];
}

export type TTextAction = 'heading' | 'bold' | 'italic' | 'list' | 'table';

const PREFIX = /^\s*(?:#{2,3}\s+|-{1,4}\s+|[•·*]\s+|\d{1,3}[.)]\s+)?/;

const TABLE = '| Coluna 1 | Coluna 2 |\n|---|---|\n| valor | valor |';

/** The whole lines the selection touches. */
function linesAround(value: string, start: number, end: number) {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  // A selection that ends right after a line break does not take the next.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const stop = value.indexOf('\n', last);
  const to = stop < 0 ? value.length : stop;
  return { from: start ? from : 0, to, lines: value.slice(from, to) };
}

function replaceLines(
  value: string,
  start: number,
  end: number,
  change: (lines: string[]) => string[]
): ITextEdit {
  const { from, to, lines } = linesAround(value, start, end);
  const insert = change(lines.split('\n')).join('\n');
  const caret = from + insert.length;
  return { from, to, insert, select: [start === end ? caret : from, caret] };
}

/** `**` or `*` around the selection; around each line when it has several. */
function emphasis(
  value: string,
  start: number,
  end: number,
  mark: '**' | '*'
): ITextEdit {
  // Spaces at the ends stay outside, or the mark would not open.
  while (start < end && /\s/.test(value[start])) start += 1;
  while (end > start && /\s/.test(value[end - 1])) end -= 1;
  const size = mark.length;
  const text = value.slice(start, end);

  if (!text) {
    const word = 'texto';
    return {
      from: start,
      to: end,
      insert: `${mark}${word}${mark}`,
      select: [start + size, start + size + word.length],
    };
  }

  const before = /\**$/.exec(value.slice(0, start))![0].length;
  const after = /^\**/.exec(value.slice(end))![0].length;
  const stars = Math.min(before, after);
  // One star is italic, two are bold, three are both.
  const marked = size === 2 ? stars >= 2 : stars % 2 === 1;
  if (marked) {
    return {
      from: start - size,
      to: end + size,
      insert: text,
      select: [start - size, end - size],
    };
  }

  const wrap = (line: string) => {
    const lead = PREFIX.exec(line)![0];
    const body = line.slice(lead.length).trimEnd();
    return body ? `${lead}${mark}${body}${mark}` : line;
  };
  const insert = text.includes('\n')
    ? text.split('\n').map(wrap).join('\n')
    : `${mark}${text}${mark}`;
  return {
    from: start,
    to: end,
    insert,
    select: text.includes('\n')
      ? [start, start + insert.length]
      : [start + size, end + size],
  };
}

export function textEdit(
  action: TTextAction,
  value: string,
  start: number,
  end: number
): ITextEdit {
  if (action === 'bold') return emphasis(value, start, end, '**');
  if (action === 'italic') return emphasis(value, start, end, '*');

  if (action === 'heading') {
    // Title, subtitle, plain line.
    return replaceLines(value, start, end, (lines) =>
      lines.map((line) => {
        if (/^\s*###\s+/.test(line)) return line.replace(/^\s*###\s+/, '');
        if (/^\s*##\s+/.test(line)) return line.replace(/^\s*##\s+/, '### ');
        return line.trim() || lines.length === 1 ? `## ${line.trim()}` : line;
      })
    );
  }

  if (action === 'list') {
    return replaceLines(value, start, end, (lines) => {
      const written = lines.filter((line) => line.trim());
      const listed =
        written.length > 0 && written.every((l) => /^\s*-\s+/.test(l));
      return lines.map((line) => {
        if (listed) return line.replace(/^(\s*)-\s+/, '$1');
        if (!line.trim() && lines.length > 1) return line;
        return `- ${line.replace(PREFIX, '')}`;
      });
    });
  }

  // A table goes on lines of its own, after the current one.
  const { from, to, lines } = linesAround(value, end, end);
  const at = lines.trim() ? to : from;
  const head = value.slice(0, at);
  const tail = value.slice(to);
  const gapBefore = !head.trim()
    ? ''
    : /\n\n$/.test(head)
      ? ''
      : head.endsWith('\n')
        ? '\n'
        : '\n\n';
  const gapAfter = !tail.trim()
    ? ''
    : /^\n\n/.test(tail)
      ? ''
      : tail.startsWith('\n')
        ? '\n'
        : '\n\n';
  const insert = `${gapBefore}${TABLE}${gapAfter}`;
  const cell = at + gapBefore.length + 2;
  return { from: at, to, insert, select: [cell, cell + 'Coluna 1'.length] };
}

/** `null` when pasting needs no change, so the browser does it itself. */
export function pasteEdit(
  value: string,
  start: number,
  end: number,
  pasted: string,
  max: number
): ITextEdit | null {
  const plain = pasted.replace(/\r\n?/g, '\n');
  if (normalize(plain) === plain) return null;
  // The blank lines around the fragment are kept: they separate it from what
  // is already written.
  const lead = /^(?:[^\S\n]*\n)*/.exec(plain)![0];
  const tail = /\n\s*$/.exec(plain.slice(lead.length))?.[0] ?? '';
  const body = plain.slice(lead.length, plain.length - tail.length);
  let insert = normalize(body);
  // A converted list must not glue to the sentence it is pasted after.
  const midLine = start > 0 && !lead && value[start - 1] !== '\n';
  if (midLine && /\[list/i.test(body) && /^(?:- |\d+\. )/.test(insert)) {
    insert = `\n${insert}`;
  }
  insert = normalize(lead) + insert + normalize(tail);
  insert = insert.slice(0, Math.max(0, max - value.length + (end - start)));
  const caret = start + insert.length;
  return { from: start, to: end, insert, select: [caret, caret] };
}
