/**
 * Text helpers of the race document parser. Pure: no mongoose, no fs.
 */

export const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const slugify = (text: string) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Slugs that collide with fixed routes under /races. */
export const RESERVED_RACE_SLUGS: readonly string[] = ['importar'];

export const isReservedRaceSlug = (slug: string) =>
  RESERVED_RACE_SLUGS.includes(slug.trim().toLowerCase());

export const reservedSlugMessage = (slug: string) =>
  `O endereço "${slug}" é reservado pelo sistema. Mude o nome da raça no documento.`;

export const titleCase = (text: string) =>
  text
    .toLocaleLowerCase('pt-BR')
    .replace(
      /(^|\s)(\S)/g,
      (_m, a: string, b: string) => `${a}${b.toLocaleUpperCase('pt-BR')}`
    );

export const upperFirst = (text: string) =>
  text.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'));

/** `[texto](url)` → `texto`, in one linear pass (no backtracking). */
function stripLinks(text: string): string {
  let out = '';
  let i = 0;
  let close = -1; // next "]" at or after i, found once per "]"
  while (i < text.length) {
    const open = text.indexOf('[', i);
    if (open === -1) break;
    if (close < open) {
      close = text.indexOf(']', open);
      if (close === -1) break;
    }
    if (text[close + 1] !== '(') {
      // Every "[" up to this "]" reaches the same "]": none can match.
      out += text.slice(i, close + 1);
      i = close + 1;
      continue;
    }
    const end = text.indexOf(')', close + 2);
    if (end === -1) break; // no ")" later on: nothing else can match
    out += text.slice(i, open) + text.slice(open + 1, close);
    i = end + 1;
  }
  return out + text.slice(i);
}

/** `**x**` → `x`, linear. */
function stripBold(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('**', i);
    if (open === -1) break;
    // `(.+?)` needs one char, then the first "**" after it.
    const end = text.indexOf('**', open + 3);
    if (end === -1) break; // no closer later on: nothing else can match
    out += text.slice(i, open) + text.slice(open + 2, end);
    i = end + 2;
  }
  return out + text.slice(i);
}

const ITALIC_PREFIX = /[\s(]/;
const ITALIC_SUFFIX = /[\s).,;:]/;

/** `*x*` → `x` when it opens after a space/"(" and closes before punctuation. */
function stripItalic(text: string): string {
  if (!text.includes('*')) return text;
  // Valid closers, in order; an opener takes the first one two chars after it.
  const closers: number[] = [];
  for (let j = text.indexOf('*'); j !== -1; j = text.indexOf('*', j + 1)) {
    const next = text[j + 1];
    if (next === undefined || ITALIC_SUFFIX.test(next)) closers.push(j);
  }
  let out = '';
  let last = 0;
  let c = 0;
  let i = text.indexOf('*');
  while (i !== -1 && c < closers.length) {
    const prev = i === 0 ? '' : text[i - 1];
    const after = text[i + 1];
    const opens =
      i >= last &&
      (i === 0 || ITALIC_PREFIX.test(prev)) &&
      after !== undefined &&
      !/\s/.test(after);
    if (opens) {
      while (c < closers.length && closers[c] < i + 2) c += 1;
      if (c >= closers.length) break;
      const end = closers[c];
      if (!text.slice(i + 1, end).includes('\n')) {
        out += text.slice(last, i) + text.slice(i + 1, end);
        last = end + 1;
        c += 1;
        i = text.indexOf('*', last);
        continue;
      }
    }
    i = text.indexOf('*', i + 1);
  }
  return out + text.slice(last);
}

/** Tira a marcação markdown que o fórum/enciclopédia não renderiza. */
export const clean = (text: string) =>
  stripItalic(stripBold(stripLinks(text)))
    .replace(/\s+/g, ' ')
    .trim();

/** Removes `(…)` groups and the spaces around them (first ")" wins), linear. */
export function stripParens(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('(', i);
    if (open === -1) break;
    const end = text.indexOf(')', open + 1);
    if (end === -1) break;
    out += text.slice(i, open).trimEnd();
    i = end + 1;
    while (i < text.length && /\s/.test(text[i])) i += 1;
  }
  return (out + text.slice(i)).trim();
}

export const noPeriod = (text: string) => text.replace(/[.\s]+$/, '').trim();

/** Limits of one document (also applied by the command-line importer). */
export const RACE_DOC_LIMITS = {
  /** Whole document, in bytes (UTF-8). */
  textBytes: 512 * 1024,
  subraces: 20,
  evolutions: 10,
  lineages: 30,
  traitsPerBlock: 80,
  name: 80,
  longText: 20_000,
  cell: 500,
  /** The "Opções" cell of the creation-choices table packs several options. */
  choiceCell: 2000,
} as const;

/** Longest line the parser accepts (real documents stay under 1 KB). */
export const MAX_LINE_CHARS = 20_000;

export interface ISanitized {
  text: string;
  /** Real HTML tags removed. */
  tags: number;
  /** 1-based lines longer than `MAX_LINE_CHARS`. */
  longLines: number[];
  /** 1-based line of a `<!--` with no `-->` (the rest of the text was dropped). */
  unclosedComment?: number;
}

/** Comments out of `text`, keeping the line breaks; linear (indexOf only). */
function stripComments(text: string): {
  text: string;
  unclosedComment?: number;
} {
  let out = '';
  let i = 0;
  let unclosedComment: number | undefined;
  for (;;) {
    const open = text.indexOf('<!--', i);
    if (open === -1) break;
    const close = text.indexOf('-->', open + 4);
    const end = close === -1 ? text.length : close + 3;
    if (close === -1) unclosedComment = text.slice(0, open).split('\n').length;
    out += text.slice(i, open) + text.slice(open, end).replace(/[^\n]/g, '');
    i = end;
  }
  return { text: out + text.slice(i), unclosedComment };
}

/**
 * Strips what must never reach the database: control characters, invisible
 * direction/line-separator characters, HTML comments (the template markers)
 * and raw HTML tags. Line count is preserved so issue line numbers stay
 * right. Long whitespace runs collapse to one space (keeps regexes linear).
 */
export function sanitizeDoc(input: string): ISanitized {
  let tags = 0;
  const flat = input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, '');
  const { text: bare, unclosedComment } = stripComments(flat);
  const text = bare
    .replace(/<\/?[a-zA-Z][^<>\n]*>/g, () => {
      tags += 1;
      return '';
    })
    .replace(/[^\S\n]{16,}/g, ' ');
  const longLines: number[] = [];
  text.split('\n').forEach((line, i) => {
    if (line.length > MAX_LINE_CHARS) longLines.push(i + 1);
  });
  return { text, tags, longLines, unclosedComment };
}
