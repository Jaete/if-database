// Pure parsing of the forum home page "who is online" area (no network).
// Everything that comes out is sanitised: links are never copied (the page
// rebuilds /u{id} from the number), names are decoded, stripped of control
// characters and capped, inline colours are dropped. Regex style, with text
// anchors and a textual plan B, like lib/forumRss.ts.

export interface IForumOnlineUser {
  userId: number;
  name: string;
  /** From the `group-N` class; null when absent. */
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

export const FORUM_ONLINE_LIMITS = { names: 50, nameLength: 40, when: 60 };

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

const cap = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

// Plain text of a fragment: tags removed, entities decoded, whitespace folded.
function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(CONTROL, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Inner HTML of the first element whose class list has `cls` (no nested
// element of the same tag is expected inside these boxes).
function boxByClass(html: string, cls: string): string | null {
  const match = new RegExp(
    `<(div|l|span)\\s[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`,
    'i'
  ).exec(html);
  return match ? match[2] : null;
}

function toCount(raw: string): number | null {
  const n = Number(raw.replace(/[.,\s]/g, ''));
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function parseUsers(fragment: string): IForumOnlineUser[] {
  const users: IForumOnlineUser[] = [];
  const seen = new Set<number>();
  const links = fragment.matchAll(
    /<a\s[^>]*href="(?:https?:\/\/[^"/]*)?\/u(\d{1,9})"[^>]*>([\s\S]*?)<\/a>/gi
  );
  for (const link of links) {
    if (users.length >= FORUM_ONLINE_LIMITS.names) break;
    const userId = Number(link[1]);
    if (seen.has(userId)) continue;
    const name = cap(textOf(link[2]), FORUM_ONLINE_LIMITS.nameLength);
    if (!name) continue;
    seen.add(userId);
    const group = /\bgroup-(\d{1,6})\b/.exec(link[2]);
    users.push({ userId, name, groupId: group ? Number(group[1]) : null });
  }
  return users;
}

function parseRecord(text: string): IForumOnlineSnapshot['record'] {
  const match = /(?:foi de\s*)?(\d[\d.,]*)\s*(?:em\s+)?(.*)$/i.exec(text);
  if (!match) return null;
  const count = toCount(match[1]);
  if (count === null) return null;
  return {
    count,
    when: cap(match[2].trim(), FORUM_ONLINE_LIMITS.when),
  };
}

function statAfter(html: string, title: string): number | null {
  const match = new RegExp(
    `<titulo>\\s*${title}[^<]*</titulo>([\\s\\S]*?)</div>`,
    'i'
  ).exec(html);
  const num = match && /(\d[\d.,]*)/.exec(textOf(match[1]));
  return num ? toCount(num[1]) : null;
}

/** The online snapshot of a forum home page; null when the counts are missing. */
export function parseForumOnline(
  html: string,
  fetchedAt = new Date().toISOString()
): IForumOnlineSnapshot | null {
  // Counts: the dedicated box when it exists, the whole page as plan B.
  const countsText = textOf(boxByClass(html, 'sam-dadosonline') ?? html);
  const totalMatch = /\bH[áa]\s+(\d[\d.,]*)\s+usu[áa]rios?\s+online/i.exec(
    countsText
  );
  const total = totalMatch ? toCount(totalMatch[1]) : null;
  if (total === null) return null;
  const countOf = (word: string) => {
    const m = new RegExp(`(\\d[\\d.,]*)\\s+${word}`, 'i').exec(countsText);
    return (m && toCount(m[1])) ?? 0;
  };

  const box = boxByClass(html, 'sam-useronline') ?? '';
  const split = /[úu]ltimas\s+24\s+horas\s*:/i.exec(box);
  const nowPart = split ? box.slice(0, split.index) : box;
  const dayPart = split ? box.slice(split.index + split[0].length) : '';

  const recordBox = /id="recorde-online"[^>]*>([\s\S]*?)<\/span>/i.exec(html);
  const recordText = recordBox
    ? textOf(recordBox[1])
    : /(foi de\s+\d[\d.,]*[^<]*)/i.exec(textOf(html))?.[1];

  return {
    total,
    registered: countOf('registrad'),
    hidden: countOf('invis'),
    guests: countOf('visitante'),
    now: parseUsers(nowPart),
    last24h: parseUsers(dayPart),
    record: recordText ? parseRecord(recordText) : null,
    members: statAfter(html, 'Membros Registrados'),
    posts: statAfter(html, 'Mensagens enviadas'),
    fetchedAt,
  };
}
