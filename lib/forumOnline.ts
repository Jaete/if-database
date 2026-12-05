// Pure parsing of the forum home page "who is online" area (no network).
// The page carries user-written text, so the input is untrusted: parsing is a
// single linear pass (a tiny tokenizer, no lazy/nested regex quantifiers over
// page text, bounded windows around anchors). Everything that comes out is
// sanitised: links are never copied (the page rebuilds /u{id} from the number),
// names are decoded, stripped of invisible/control characters and capped by
// code points, inline colours are dropped. A page whose structure or counts do
// not add up is rejected (null) so the caller keeps its last good snapshot.

export interface IForumOnlineUser {
  userId: number;
  name: string;
  /** From the `group-N` class of a tag inside the link; null when absent. */
  groupId: number | null;
}

export interface IForumOnlineSnapshot {
  total: number;
  registered: number;
  /** Invisible users: only ever a count, never named. */
  hidden: number;
  guests: number;
  now: IForumOnlineUser[];
  last24h: IForumOnlineUser[];
  /** `when` is kept as the forum's own text (its format varies). */
  record: { count: number; when: string } | null;
  members: number | null;
  posts: number | null;
  fetchedAt: string;
}

export const FORUM_ONLINE_LIMITS = {
  names: 50,
  nameLength: 40,
  when: 60,
  /** Ceilings for any number read from the page. */
  online: 1_000_000,
  stat: 999_999_999,
  /** Allowed difference between the total and the sum of its parts. */
  skew: 2,
};

// Tags longer than this lose their tail attributes (bounds every per-tag scan).
const MAX_ATTRS = 2048;
const MAX_NAME = 32;

// ---- text sanitising

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function fromCode(code: number): string {
  // Out of range and surrogate code points are dropped.
  if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) {
    return '';
  }
  return String.fromCodePoint(code);
}

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED[name.toLowerCase()] ?? whole;
      return fromCode(dec ? Number(dec) : parseInt(hex as string, 16));
    }
  );
}

// Control (Cc), format/bidi/zero-width (Cf) and lone surrogates (Cs).
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/gu;

function clean(text: string): string {
  // ASCII whitespace first (it is Cc too), then the invisibles (U+FEFF is both
  // \s and Cf, so it must go before the fold), then the fold.
  return text
    .replace(/[\t\n\v\f\r]/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Cuts by code points so a surrogate pair is never split.
function cap(text: string, max: number): string {
  if (text.length <= max) return text;
  const points = Array.from(text);
  if (points.length <= max) return text;
  return `${points
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`;
}

// ---- tokenizer

interface ITagToken {
  kind: 'tag';
  /** Lower-case element name; '' for comments and other non-element markup. */
  name: string;
  closing: boolean;
  attrs: string;
}
interface ITextToken {
  kind: 'text';
  text: string;
}
type Token = ITagToken | ITextToken;

const isLetter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isNameChar = (c: number) =>
  isLetter(c) || (c >= 48 && c <= 57) || c === 45 || c === 58;

function tagToken(html: string, lt: number, gt: number): ITagToken {
  let p = lt + 1;
  const closing = html.charCodeAt(p) === 47;
  if (closing) p += 1;
  const nameStart = p;
  while (p < gt && p - nameStart < MAX_NAME && isNameChar(html.charCodeAt(p))) {
    p += 1;
  }
  return {
    kind: 'tag',
    name: html.slice(nameStart, p).toLowerCase(),
    closing,
    attrs: html.slice(p, Math.min(gt, p + MAX_ATTRS)),
  };
}

// Every index only moves forward, so the cost is linear in the input.
function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  const lastGt = html.lastIndexOf('>');
  let textStart = 0;
  let i = 0;
  for (;;) {
    const lt = html.indexOf('<', i);
    // After the last '>' nothing can close a tag: the rest is plain text.
    if (lt === -1 || lt > lastGt) break;
    const c = html.charCodeAt(lt + 1);
    if (!(c === 47 || c === 33 || isLetter(c))) {
      i = lt + 1; // a stray '<' in text
      continue;
    }
    const gt = html.indexOf('>', lt + 1);
    if (lt > textStart) {
      tokens.push({ kind: 'text', text: html.slice(textStart, lt) });
    }
    tokens.push(tagToken(html, lt, gt));
    textStart = gt + 1;
    i = gt + 1;
  }
  if (html.length > textStart) {
    tokens.push({ kind: 'text', text: html.slice(textStart) });
  }
  return tokens;
}

// Plain text of tokens[from, to): tags become spaces, entities are decoded.
function textOf(tokens: Token[], from: number, to: number): string {
  const parts: string[] = [];
  for (let i = from; i < to; i += 1) {
    const t = tokens[i];
    parts.push(t.kind === 'text' ? t.text : ' ');
  }
  return clean(decodeEntities(parts.join('')));
}

// ---- attributes and boxes

// Value of a double- or single-quoted attribute; attrs is already bounded.
function attrOf(attrs: string, name: string): string | null {
  const m = new RegExp(
    `(?:^|\\s)${name}\\s{0,8}=\\s{0,8}(?:"([^"]*)"|'([^']*)')`,
    'i'
  ).exec(attrs);
  return m ? (m[1] ?? m[2]) : null;
}

const hasClass = (attrs: string, cls: string) =>
  (attrOf(attrs, 'class') ?? '').split(/\s+/).includes(cls);

const BOX_TAGS = new Set(['div', 'l', 'span']);

// Token range (exclusive of the open and close tags) of the first element
// accepted by `match`, closed with depth counting on the same element name.
function findBox(
  tokens: Token[],
  match: (tag: ITagToken) => boolean
): [number, number] | null {
  let open = -1;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind === 'tag' && !t.closing && match(t)) {
      open = i;
      break;
    }
  }
  if (open === -1) return null;
  const name = (tokens[open] as ITagToken).name;
  let depth = 1;
  for (let i = open + 1; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind !== 'tag' || t.name !== name) continue;
    depth += t.closing ? -1 : 1;
    if (depth === 0) return [open + 1, i];
  }
  return null;
}

const boxByClass = (tokens: Token[], cls: string) =>
  findBox(
    tokens,
    (t) =>
      BOX_TAGS.has(t.name) && t.attrs.includes(cls) && hasClass(t.attrs, cls)
  );

// ---- numbers

const NUMBER = /^\d[\d.,]{0,11}$/;

function toCount(raw: string, max: number): number | null {
  if (!NUMBER.test(raw)) return null;
  const digits = raw.replace(/[.,]/g, '');
  if (!/^\d{1,9}$/.test(digits)) return null;
  const n = Number(digits);
  return n <= max ? n : null;
}

// Lower-cased words with trailing punctuation removed. Over-long words become
// '' so the punctuation regex never runs over attacker-sized runs.
function wordsOf(text: string): string[] {
  return text
    .split(' ')
    .map((w) =>
      w.length > 24 ? '' : w.toLowerCase().replace(/[.,;:!]+$/, '')
    );
}

// The number just before the first word accepted by `isLabel`.
function countBefore(
  words: string[],
  isLabel: (word: string) => boolean
): number | null {
  for (let i = 0; i + 1 < words.length; i += 1) {
    if (isLabel(words[i + 1])) {
      const n = toCount(words[i], FORUM_ONLINE_LIMITS.online);
      if (n !== null) return n;
    }
  }
  return null;
}

function totalOf(words: string[]): number | null {
  for (let i = 0; i + 3 < words.length; i += 1) {
    if (
      (words[i] === 'há' || words[i] === 'ha') &&
      /^usu[áa]rios?$/.test(words[i + 2]) &&
      words[i + 3] === 'online'
    ) {
      const n = toCount(words[i + 1], FORUM_ONLINE_LIMITS.online);
      if (n !== null) return n;
    }
  }
  return null;
}

// ---- users

const DAY_LABEL = /[úu]ltimas\s{1,20}24\s{1,20}horas\s{0,20}:/i;

function groupOf(attrs: string): number | null {
  const cls = attrOf(attrs, 'class');
  const m = cls && /(?:^|\s)group-(\d{1,6})(?=\s|$)/.exec(cls);
  return m ? Number(m[1]) : null;
}

const HREF = /^(?:https?:\/\/[^/]*)?\/u(\d{1,9})$/i;

// Online-now users and last-24h users from one box. The "últimas 24 horas:"
// label is looked for only in text OUTSIDE the links, so a user name cannot
// move the split.
function parseUsers(
  tokens: Token[],
  from: number,
  to: number
): { now: IForumOnlineUser[]; last24h: IForumOnlineUser[] } {
  const lists = {
    now: [] as IForumOnlineUser[],
    last24h: [] as IForumOnlineUser[],
  };
  const seen = { now: new Set<number>(), last24h: new Set<number>() };
  let section: 'now' | 'last24h' = 'now';
  let tail = ''; // last characters of outside text, for a label split by tags
  let i = from;
  while (i < to) {
    const t = tokens[i];
    if (t.kind === 'text') {
      if (section === 'now') {
        const text = tail + decodeEntities(t.text);
        if (DAY_LABEL.test(text)) section = 'last24h';
        tail = text.slice(-40);
      }
      i += 1;
      continue;
    }
    if (t.name !== 'a' || t.closing) {
      if (section === 'now') tail = (tail + ' ').slice(-40);
      i += 1;
      continue;
    }
    // Opening <a>: its content runs to the next <a> or </a>; unclosed → skip.
    let j = i + 1;
    while (
      j < to &&
      !(tokens[j].kind === 'tag' && (tokens[j] as ITagToken).name === 'a')
    ) {
      j += 1;
    }
    if (j >= to || !(tokens[j] as ITagToken).closing) {
      i = j;
      continue;
    }
    const href = attrOf(t.attrs, 'href');
    const id = href ? HREF.exec(href) : null;
    const list = lists[section];
    if (id && list.length < FORUM_ONLINE_LIMITS.names) {
      const userId = Number(id[1]);
      const name = cap(
        textOf(tokens, i + 1, j),
        FORUM_ONLINE_LIMITS.nameLength
      );
      if (name && !seen[section].has(userId)) {
        seen[section].add(userId);
        let groupId = groupOf(t.attrs);
        for (let k = i + 1; k < j && groupId === null; k += 1) {
          const inner = tokens[k];
          if (inner.kind === 'tag' && !inner.closing)
            groupId = groupOf(inner.attrs);
        }
        list.push({ userId, name, groupId });
      }
    }
    if (section === 'now') tail = (tail + ' ').slice(-40);
    i = j + 1;
  }
  return { now: lists.now, last24h: lists.last24h };
}

// ---- record and stats

// "… foi de N [em] <when>": anchored on the words "foi de".
function parseRecord(text: string): IForumOnlineSnapshot['record'] {
  const raw = text.slice(0, 400).split(' ');
  const words = wordsOf(text.slice(0, 400));
  const k = words.findIndex((w, i) => w === 'foi' && words[i + 1] === 'de');
  if (k === -1) return null;
  const count = toCount(words[k + 2] ?? '', FORUM_ONLINE_LIMITS.online);
  if (count === null) return null;
  let rest = raw.slice(k + 3);
  if (rest[0]?.toLowerCase() === 'em') rest = rest.slice(1);
  return { count, when: cap(rest.join(' ').trim(), FORUM_ONLINE_LIMITS.when) };
}

// The first number in the text that follows `<titulo>Title…</titulo>`, up to
// the enclosing </div>.
function statAfter(tokens: Token[], title: string): number | null {
  const want = title.toLowerCase();
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind !== 'tag' || t.closing || t.name !== 'titulo') continue;
    const label = tokens[i + 1];
    if (label.kind !== 'text') continue;
    if (!clean(decodeEntities(label.text)).toLowerCase().startsWith(want)) {
      continue;
    }
    let end = i + 2;
    while (end < tokens.length && end < i + 24) {
      const u = tokens[end];
      if (u.kind === 'tag' && u.name === 'div' && u.closing) break;
      end += 1;
    }
    const words = wordsOf(textOf(tokens, i + 2, end));
    for (const w of words) {
      const n = toCount(w, FORUM_ONLINE_LIMITS.stat);
      if (n !== null) return n;
    }
    return null;
  }
  return null;
}

const isRecordBox = (t: ITagToken) =>
  t.attrs.includes('recorde-online') &&
  (attrOf(t.attrs, 'id') === 'recorde-online' ||
    hasClass(t.attrs, 'recorde-online'));

/**
 * The online snapshot of a forum home page. Null when the expected boxes are
 * missing or the counts are absent or inconsistent (the caller keeps its last
 * good snapshot).
 */
export function parseForumOnline(
  html: string,
  fetchedAt = new Date().toISOString()
): IForumOnlineSnapshot | null {
  const tokens = tokenize(html);

  const countsBox = boxByClass(tokens, 'sam-dadosonline');
  if (!countsBox) return null;
  const words = wordsOf(textOf(tokens, countsBox[0], countsBox[1]));
  const total = totalOf(words);
  const registered = countBefore(words, (w) => w.startsWith('registrad'));
  const hidden = countBefore(words, (w) => w.startsWith('invis'));
  const guests = countBefore(words, (w) => w.startsWith('visitante'));
  if (
    total === null ||
    registered === null ||
    hidden === null ||
    guests === null
  ) {
    return null;
  }
  if (
    registered > total ||
    hidden > total ||
    guests > total ||
    Math.abs(registered + hidden + guests - total) > FORUM_ONLINE_LIMITS.skew
  ) {
    return null;
  }

  const usersBox = boxByClass(tokens, 'sam-useronline');
  const { now, last24h } = usersBox
    ? parseUsers(tokens, usersBox[0], usersBox[1])
    : { now: [], last24h: [] };
  // The named list can never be longer than the count, and cannot be empty
  // when the count says someone is there (the markup changed).
  if (now.length > registered || (registered > 0 && now.length === 0)) {
    return null;
  }

  const recordBox = findBox(tokens, isRecordBox);
  const record = recordBox
    ? parseRecord(textOf(tokens, recordBox[0], recordBox[1]))
    : null;

  return {
    total,
    registered,
    hidden,
    guests,
    now,
    last24h,
    record,
    members: statAfter(tokens, 'Membros Registrados'),
    posts: statAfter(tokens, 'Mensagens enviadas'),
    fetchedAt,
  };
}
