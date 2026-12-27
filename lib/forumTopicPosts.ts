/**
 * Reads one page of a Forumeiros (phpBB2 base) topic as an ANONYMOUS visitor
 * sees it: who wrote each post. Pure string scanning, no I/O and no HTML
 * library; the input can be ~400 KB and contain hostile post content, so the
 * scan is a single linear pass over the tags (no recursion, no backtracking
 * regexes on the page) with a work budget.
 *
 * Real shape (measured):
 *   <p class="pagina-n">Página <strong>3</strong> de <strong>3</strong></p>
 *   <div class="posts">
 *     <div id="p2828" class="poster-row post--2828">
 *       <div class="poster-right">
 *         <div class="postbody">…<div class="content">…user content…</div></div>
 *         <div class="poster-user"><div class="poster-player">
 *           <span …><strong>Name</strong></span></div>…</div>
 *       </div>
 *     </div> …
 * The anonymous visitor gets the name only (no /u<ID> link). Ad rows come as
 * id 0 ("Conteúdo patrocinado") and are dropped. The author is taken from the
 * `.poster-user` that is a direct child of the row's `.poster-right` (a sibling
 * of `.postbody`, which holds the user content), so a fake one written
 * inside the post content (a deeper node) never counts. The post date follows
 * the same rule: `.poster-right > .postbody > .poster-info > .poster-link >
 * span.poster-date`.
 */

export interface ITopicPost {
  id: number;
  author: string;
  /** As rendered: "Hoje às 10:35", "24/12/2026, 18:45". */
  date?: string;
}

export interface ITopicPage {
  posts: ITopicPost[];
  page: { current: number; total: number } | null;
  pageSize?: number;
}

export const MAX_HTML_LENGTH = 2_000_000;
export const MAX_AUTHOR_LENGTH = 100;
const MAX_TAG_LENGTH = 4096;
const WORK_BUDGET = 20_000_000;

const EMPTY = (): ITopicPage => ({ posts: [], page: null });

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ccedil: 'ç',
  Ccedil: 'Ç',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
};
const ACCENTS: Record<string, string> = {
  acute: '\u0301',
  grave: '\u0300',
  circ: '\u0302',
  tilde: '\u0303',
  uml: '\u0308',
};

const decodeEntity = (whole: string, body: string): string => {
  if (body[0] === '#') {
    const hex = body[1] === 'x' || body[1] === 'X';
    const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (
      !Number.isFinite(code) ||
      code <= 0 ||
      code > 0x10ffff ||
      (code >= 0xd800 && code <= 0xdfff)
    ) {
      return whole;
    }
    return String.fromCodePoint(code);
  }
  if (Object.hasOwn(NAMED, body)) return NAMED[body];
  const m = /^([a-zA-Z])(acute|grave|circ|tilde|uml)$/.exec(body);
  if (m) return m[1] + ACCENTS[m[2]];
  return whole;
};

/** Plain text of an HTML fragment, used for author names. */
export function textOfFragment(fragment: string): string {
  let out = '';
  let i = 0;
  while (i < fragment.length) {
    const lt = fragment.indexOf('<', i);
    if (lt === -1) {
      out += fragment.slice(i);
      break;
    }
    out += fragment.slice(i, lt);
    const gt = fragment.indexOf('>', lt);
    if (gt === -1) break;
    i = gt + 1;
  }
  let text = out.replace(
    /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi,
    (w, b) => decodeEntity(w, b)
  );
  text = text
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > MAX_AUTHOR_LENGTH) {
    text = text.slice(0, MAX_AUTHOR_LENGTH);
    const last = text.charCodeAt(text.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
    text = text.trim();
  }
  return text;
}

/** ASCII-only lowercase: keeps the length, so indexes match the source. */
const asciiLower = (value: string): string =>
  value.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

const hasToken = (value: string | null, token: string): boolean =>
  value !== null && value.split(/\s+/).includes(token);

/** Attribute value of a tag source (`<div a="b" c=d>`), case-insensitive name. */
function attrOf(tag: string, name: string): string | null {
  const lower = asciiLower(tag);
  let from = 0;
  for (;;) {
    const at = lower.indexOf(name, from);
    if (at === -1) return null;
    from = at + name.length;
    const before = lower.charCodeAt(at - 1);
    // Must start an attribute (preceded by whitespace/quote), not end another.
    if (
      !(
        before === 32 ||
        before === 9 ||
        before === 10 ||
        before === 13 ||
        before === 34 ||
        before === 39 ||
        before === 47
      )
    ) {
      continue;
    }
    let j = from;
    while (j < tag.length && /\s/.test(tag[j])) j += 1;
    if (tag[j] !== '=') continue;
    j += 1;
    while (j < tag.length && /\s/.test(tag[j])) j += 1;
    const q = tag[j];
    if (q === '"' || q === "'") {
      const end = tag.indexOf(q, j + 1);
      if (end === -1) return null;
      return tag.slice(j + 1, end);
    }
    let end = j;
    while (end < tag.length && !/[\s>]/.test(tag[end])) end += 1;
    return tag.slice(j, end);
  }
}

type Role =
  | 'posts'
  | 'row'
  | 'right'
  | 'body'
  | 'info'
  | 'link'
  | 'user'
  | 'player'
  | 'other';

interface IFrame {
  role: Role;
  /** Start of the author text, for `player`. */
  textFrom?: number;
}

function readPageInfo(html: string, limit: number) {
  const marker = 'Página <strong>';
  let from = 0;
  for (;;) {
    const at = html.indexOf(marker, from);
    if (at === -1 || at >= limit) return null;
    from = at + marker.length;
    const m = /^([0-9]{1,9})<\/strong> de <strong>([0-9]{1,9})<\/strong>/.exec(
      html.slice(from, from + 60)
    );
    if (!m) continue;
    const current = Number(m[1]);
    const total = Number(m[2]);
    if (
      Number.isSafeInteger(current) &&
      Number.isSafeInteger(total) &&
      current >= 1 &&
      total >= 1
    ) {
      return { current, total };
    }
  }
}

export function parseTopicPage(html: string): ITopicPage {
  if (typeof html !== 'string' || html.length === 0) return EMPTY();
  if (html.length > MAX_HTML_LENGTH) return EMPTY();

  const lower = asciiLower(html);
  const stack: IFrame[] = [];
  const found = new Map<number, Omit<ITopicPost, 'id'>>();
  let postsAt = -1;
  let row: { id: number; author: string | null; date?: string } | null = null;
  let inUser = false;
  let inPlayer = false;
  let work = 0;
  let i = 0;
  const n = html.length;

  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    work += lt - i + 1;
    if (lower.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) break;
      i = end + 3;
      continue;
    }
    const closing = html[lt + 1] === '/';
    const nameStart = lt + (closing ? 2 : 1);
    let nameEnd = nameStart;
    while (
      nameEnd < n &&
      nameEnd - nameStart < 16 &&
      /[a-zA-Z0-9]/.test(html[nameEnd])
    ) {
      nameEnd += 1;
    }
    if (nameEnd === nameStart) {
      i = lt + 1;
      continue;
    }
    // Find the end of the tag, quote-aware, with a hard cap.
    let j = nameEnd;
    let quote = '';
    const cap = Math.min(n, lt + MAX_TAG_LENGTH);
    let end = -1;
    while (j < cap) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        end = j;
        break;
      }
      j += 1;
    }
    work += j - lt;
    if (work > WORK_BUDGET) return EMPTY();
    if (end === -1) {
      i = lt + 1;
      continue;
    }
    const name = lower.slice(nameStart, nameEnd);
    const tag = html.slice(lt, end + 1);
    i = end + 1;

    if (!closing && (name === 'script' || name === 'style')) {
      if (tag.endsWith('/>')) continue;
      const close = lower.indexOf('</' + name, i);
      if (close === -1) break;
      work += close - i;
      i = close;
      continue;
    }
    if (
      !closing &&
      name === 'span' &&
      row &&
      !row.date &&
      stack[stack.length - 1]?.role === 'link' &&
      hasToken(attrOf(tag, 'class'), 'poster-date')
    ) {
      const close = lower.indexOf('</span', i);
      if (close !== -1 && close - i <= MAX_TAG_LENGTH) {
        row.date = textOfFragment(html.slice(i, close));
      }
      continue;
    }
    if (name !== 'div') continue;

    if (closing) {
      const frame = stack.pop();
      if (!frame) continue;
      if (frame.role === 'player' && row && row.author === null) {
        const text = textOfFragment(html.slice(frame.textFrom ?? lt, lt));
        row.author = text;
        inPlayer = false;
      } else if (frame.role === 'user') {
        inUser = false;
      } else if (frame.role === 'row') {
        if (row && row.author) {
          found.set(row.id, {
            author: row.author,
            ...(row.date ? { date: row.date } : {}),
          });
        }
        row = null;
        inUser = false;
        inPlayer = false;
      }
      continue;
    }

    if (tag.endsWith('/>')) continue; // self-closing div: no content
    const cls = attrOf(tag, 'class');
    const parent = stack.length ? stack[stack.length - 1] : null;
    let role: Role = 'other';
    if (!row && hasToken(cls, 'posts') && (!parent || parent.role !== 'row')) {
      role = 'posts';
      if (postsAt === -1) postsAt = lt;
    } else if (parent && parent.role === 'posts') {
      const idAttr = attrOf(tag, 'id');
      const m = idAttr === null ? null : /^p([0-9]{1,12})$/.exec(idAttr);
      if (m && hasToken(cls, 'poster-row') && hasToken(cls, `post--${m[1]}`)) {
        const id = Number(m[1]);
        if (Number.isSafeInteger(id) && id > 0) {
          role = 'row';
          row = { id, author: null };
        } else {
          role = 'other'; // id 0 (ads) or unsafe numbers: ignored subtree
        }
      }
    } else if (row && parent && parent.role === 'row') {
      if (hasToken(cls, 'poster-right')) role = 'right';
    } else if (row && parent && parent.role === 'right') {
      if (hasToken(cls, 'poster-user')) {
        role = 'user';
        inUser = true;
      } else if (hasToken(cls, 'postbody')) {
        role = 'body';
      }
    } else if (row && parent && parent.role === 'body') {
      if (hasToken(cls, 'poster-info')) role = 'info';
    } else if (row && parent && parent.role === 'info') {
      if (hasToken(cls, 'poster-link')) role = 'link';
    } else if (
      row &&
      inUser &&
      !inPlayer &&
      row.author === null &&
      hasToken(cls, 'poster-player')
    ) {
      role = 'player';
      inPlayer = true;
    }
    stack.push(role === 'player' ? { role, textFrom: end + 1 } : { role });
  }

  const posts = [...found.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([id, post]) => ({ id, ...post }));
  return {
    posts,
    page: readPageInfo(html, postsAt === -1 ? n : postsAt),
  };
}
