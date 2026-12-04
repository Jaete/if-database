// Pure parsing of the forum RSS (no network). Everything that comes out is
// sanitised: links are rebuilt from id + slug, texts are capped and stripped
// of control characters.
import { PORTAL_FEED_LIMITS, type IForumTopicEntry } from './portalFeeds';
import { PORTAL_TEXT } from './portalLimits';

const TOPIC_PATH = /^\/t(\d{1,9})(?:p\d+)?-([a-z0-9-]{1,120})$/;
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi,
    (whole, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED[name.toLowerCase()] ?? whole;
      const code = dec ? Number(dec) : parseInt(hex as string, 16);
      try {
        return String.fromCodePoint(code);
      } catch {
        return '';
      }
    }
  );
}

// Text of a tag: CDATA is taken as is, anything else has its entities decoded.
function tagText(xml: string, tag: string): string {
  const match = new RegExp(
    `<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`,
    'i'
  ).exec(xml);
  if (!match) return '';
  const raw = match[1];
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return (cdata ? cdata[1] : decodeEntities(raw)).replace(CONTROL, '');
}

const cap = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** The entries of an RSS body; items from another origin or with a bad link are dropped. */
export function parseForumRss(xml: string, origin: string): IForumTopicEntry[] {
  const entries: IForumTopicEntry[] = [];
  const seen = new Set<number>();
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  for (const item of items) {
    if (entries.length >= PORTAL_FEED_LIMITS.entries) break;
    let url: URL;
    try {
      url = new URL(tagText(item, 'link').trim());
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    const match = TOPIC_PATH.exec(url.pathname);
    if (!match) continue;
    const time = Date.parse(tagText(item, 'pubDate').trim());
    if (Number.isNaN(time)) continue;
    const rawTitle = cap(
      tagText(item, 'title').replace(/\s+/g, ' ').trim(),
      PORTAL_TEXT.title * 3
    );
    if (!rawTitle) continue;
    const topicId = Number(match[1]);
    if (seen.has(topicId)) continue;
    seen.add(topicId);
    entries.push({
      topicId,
      path: `/t${match[1]}-${match[2]}`,
      rawTitle,
      author: cap(
        tagText(item, 'dc:creator').replace(/\s+/g, ' ').trim(),
        PORTAL_TEXT.short * 2
      ),
      category: cap(
        tagText(item, 'category').replace(/\s+/g, ' ').trim(),
        PORTAL_TEXT.short * 2
      ),
      excerpt: cap(tagText(item, 'description').trim(), 2000),
      lastPostAt: new Date(time).toISOString(),
    });
  }
  return entries;
}

/**
 * First-post excerpt without the forum's own markup (CSS blocks, `[tag]`
 * BBCode). Returns '' when what is left does not read as prose.
 */
export function cleanForumExcerpt(text: string): string {
  let out = text;
  for (let i = 0; i < 5; i += 1) {
    const next = out.replace(/[^{}]*\{[^{}]*\}/g, ' ');
    if (next === out) break;
    out = next;
  }
  out = out
    .replace(/\[\/?[a-z][a-z0-9_-]*(?:=[^\]]*)?\]/gi, ' ')
    .replace(/\s*(?:\.{3}|…)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (out.length < 30 || /[{};]/.test(out)) return '';
  return out;
}

const TITLE_PREFIX =
  /^\s*[[(]\s*(?:aventura|conclu[ií]d[oa]|cancelad[oa])\s*[\])]\s*[-–—:]?\s*/i;

/** The topic title without "[Aventura] -", "[Concluido] -", "(Concluído)" prefixes. */
export function cleanForumTitle(raw: string): string {
  let title = raw;
  for (let i = 0; i < 4; i += 1) {
    const next = title.replace(TITLE_PREFIX, '');
    if (next === title) break;
    title = next;
  }
  return title.trim() || raw.trim();
}
