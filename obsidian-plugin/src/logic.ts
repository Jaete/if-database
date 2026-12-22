/** Pure logic of the plugin: no Obsidian, no network. */

export interface IAlertItem {
  id: string;
  key: string;
  topicTitle: string;
  text: string;
  url?: string;
  createdAt: string;
}

export interface IAlertBatch {
  /** Sent while nothing was listening. */
  backlog: boolean;
  items: IAlertItem[];
}

export const DEFAULT_APP_URL = 'https://if-database.onrender.com';
export const NOTE_PATH = 'Avisos IF.md';
export const NOTE_HEADER = '# Avisos IF\n';

export const BACKOFF_MIN_MS = 5_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** `attempt` starts at 0. */
export const backoffDelay = (attempt: number) =>
  Math.min(BACKOFF_MIN_MS * 2 ** Math.min(attempt, 10), BACKOFF_MAX_MS);

/** Origin of the app, or null. Plain http only for a local server. */
export function normalizeAppUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export interface ISseEvent {
  event: string;
  data: string;
}

/** Feed it text chunks of any size; returns the events completed so far. */
export function createSseParser(): (chunk: string) => ISseEvent[] {
  let buffer = '';
  return (chunk) => {
    buffer = (buffer + chunk).replace(/\r\n/g, '\n');
    const out: ISseEvent[] = [];
    let end = buffer.indexOf('\n\n');
    while (end >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) {
          data.push(line.slice(5).replace(/^ /, ''));
        }
      }
      if (data.length) out.push({ event, data: data.join('\n') });
      end = buffer.indexOf('\n\n');
    }
    return out;
  };
}

/** Reads the data of an `alerts` event, dropping anything malformed. */
export function parseAlertBatch(data: string): IAlertBatch {
  let raw: { backlog?: unknown; items?: unknown };
  try {
    raw = JSON.parse(data) ?? {};
  } catch {
    return { backlog: false, items: [] };
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).filter(
    (i): i is IAlertItem =>
      !!i &&
      typeof i.id === 'string' &&
      typeof i.key === 'string' &&
      typeof i.topicTitle === 'string' &&
      typeof i.text === 'string' &&
      typeof i.createdAt === 'string'
  );
  return { backlog: raw.backlog === true, items };
}

const oneLine = (value: string) =>
  value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();

/**
 * Server text (forum titles and names) as inert Markdown: no links, embeds,
 * code, HTML, math, comments or template tags.
 */
export const escapeMarkdown = (value: string) =>
  oneLine(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_~=|#^[\]$%!{}]/g, '\\$&')
    // Zero-width space: no autolink out of a URL, `www.` or e-mail address.
    .replace(/([a-z][a-z0-9+.-]*):(?=\S)/gi, '$1:\u200b')
    .replace(/www\./gi, (www) => `${www.slice(0, 3)}\u200b.`)
    .replace(/@(?=\S)/g, '@\u200b');

const safeUrl = (url: unknown) =>
  typeof url === 'string' && /^https:\/\/[^\s()<>[\]`\\"]+$/.test(url)
    ? url
    : null;

/** Hidden in reading view; what makes a repeated alert recognisable. */
export const alertMarker = (key: string) =>
  `%%if-aviso:${key.replace(/[^A-Za-z0-9:._-]/g, '')}%%`;

const pad = (n: number) => String(n).padStart(2, '0');

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())} · `;
}

export function formatAlertLine(item: IAlertItem): string {
  const url = safeUrl(item.url);
  return (
    `- ${when(item.createdAt)}**${escapeMarkdown(item.topicTitle)}**: ` +
    escapeMarkdown(item.text) +
    (url ? ` ([abrir](${url}))` : '') +
    ` ${alertMarker(item.key)}`
  );
}

export const backlogTitle = (count: number) =>
  `${count} avisos enquanto você estava fora`;

/** Appends what the note does not have yet. `added` is what was written. */
export function appendAlerts(
  content: string,
  batch: IAlertBatch
): { content: string; added: IAlertItem[] } {
  const seen = new Set<string>();
  const added = batch.items.filter((item) => {
    const marker = alertMarker(item.key);
    if (seen.has(marker) || content.includes(marker)) return false;
    seen.add(marker);
    return true;
  });
  if (!added.length) return { content, added };
  const lines = added.map(formatAlertLine).join('\n');
  const title =
    batch.backlog && added.length > 1
      ? `**${backlogTitle(added.length)}**\n\n`
      : '';
  const base = (content.trim() ? content : NOTE_HEADER).replace(/\n+$/, '');
  // A blank line starts a new block, except when continuing the list.
  const last = base.slice(base.lastIndexOf('\n') + 1);
  const gap = !title && last.startsWith('- ') ? '\n' : '\n\n';
  return { content: `${base}${gap}${title}${lines}\n`, added };
}

/** Text of the notification; a Notice shows plain text. */
export function noticeText(batch: IAlertBatch, added: IAlertItem[]): string {
  if (added.length > 1) {
    return batch.backlog
      ? backlogTitle(added.length)
      : `${added.length} avisos novos`;
  }
  const [item] = added;
  return `${oneLine(item.topicTitle)}: ${oneLine(item.text)}`;
}
