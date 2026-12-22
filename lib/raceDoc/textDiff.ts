export interface ITextDiffPart {
  type: 'same' | 'del' | 'add';
  text: string;
}

// LCS table cells allowed per level (Uint16 cells: 2000 x 2000 = 8 MB).
const MAX_CELLS = 4_000_000;
const MAX_TOKENS = 2000;

const WORDS = /\s+|[^\s]+/g;
const SENTENCES = /[^.!?\n]*(?:[.!?]+\s*|\n+|$)/g;

const words = (text: string) => text.match(WORDS) ?? [];
const sentences = (text: string) =>
  (text.match(SENTENCES) ?? []).filter((s) => s !== '');

type TOp = [type: 'same' | 'del' | 'add', token: string];

/** Classic LCS backtrack over `a` and `b`; callers guarantee the size cap. */
function lcs(a: string[], b: string[]): TOp[] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const ops: TOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push(['same', a[i]]);
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      ops.push(['del', a[i++]]);
    } else {
      ops.push(['add', b[j++]]);
    }
  }
  while (i < n) ops.push(['del', a[i++]]);
  while (j < m) ops.push(['add', b[j++]]);
  return ops;
}

/** Diff of two token lists: shared edges are trimmed, then LCS if small enough. */
function diffTokens(a: string[], b: string[]): TOp[] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if (
    midA.length > MAX_TOKENS ||
    midB.length > MAX_TOKENS ||
    (midA.length + 1) * (midB.length + 1) > MAX_CELLS
  ) {
    return null;
  }
  return [
    ...a.slice(0, start).map((t): TOp => ['same', t]),
    ...lcs(midA, midB),
    ...a.slice(endA).map((t): TOp => ['same', t]),
  ];
}

const merge = (ops: TOp[]): ITextDiffPart[] => {
  const out: ITextDiffPart[] = [];
  for (const [type, text] of ops) {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += text;
    else out.push({ type, text });
  }
  return out;
};

/**
 * Word-by-word diff in linear space for the common case. Pure and bounded:
 * with more than ~2000 differing words it compares by sentence, and past that
 * it keeps the shared start/end and shows the middle as one removal + addition,
 * so hostile input never costs more than a few million steps.
 */
export function textDiff(before: string, after: string): ITextDiffPart[] {
  if (before === after) return before ? [{ type: 'same', text: before }] : [];
  const byWord = diffTokens(words(before), words(after));
  if (byWord) return merge(byWord);
  const bySentence = diffTokens(sentences(before), sentences(after));
  if (bySentence) return merge(bySentence);

  let start = 0;
  const max = Math.min(before.length, after.length);
  while (start < max && before[start] === after[start]) start++;
  let endA = before.length;
  let endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA--;
    endB--;
  }
  const ops: TOp[] = [];
  if (start) ops.push(['same', before.slice(0, start)]);
  if (endA > start) ops.push(['del', before.slice(start, endA)]);
  if (endB > start) ops.push(['add', after.slice(start, endB)]);
  if (endA < before.length) ops.push(['same', before.slice(endA)]);
  return merge(ops);
}
