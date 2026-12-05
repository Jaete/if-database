// Pure: turns forum feed snapshots into the items an automatic block renders.
// Nothing here is stored; the block's own `items` stay as the fallback.
import type {
  IPortalAutoSource,
  IPortalBlock,
  IPortalContent,
  IPortalOnlineBlock,
  IPortalNews,
  IPortalQuest,
  IPortalRow,
  IPortalSpotlightBlock,
  IPortalSpotlightPost,
} from '../db/portal/portal';
import type { IForumOnlineSnapshot } from './forumOnline';
import { cleanForumExcerpt, cleanForumTitle } from './forumRss';
import {
  PORTAL_FEEDS,
  type IForumTopicEntry,
  type PortalFeedSnapshots,
} from './portalFeeds';
import { PORTAL_SPOTLIGHT, PORTAL_TEXT } from './portalLimits';

const DEFAULT_SYMBOL = '⚔';

const cap = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** dd/mm/aaaa in the forum's time zone (GMT-3). */
export const formatFeedDate = (iso: string) => dateFormat.format(new Date(iso));

// Stable pick: the same topic always gets the same art.
function pickImage(source: IPortalAutoSource, topicId: number) {
  const images = source.images;
  return images && images.length > 0
    ? images[topicId % images.length]
    : undefined;
}

export function questFromEntry(
  entry: IForumTopicEntry,
  source: IPortalAutoSource
): IPortalQuest {
  const excerpt = cleanForumExcerpt(entry.excerpt);
  const by = entry.author ? `Aberta por ${entry.author}. ` : '';
  const last = `${by}Última mensagem em ${formatFeedDate(entry.lastPostAt)}.`;
  const image = pickImage(source, entry.topicId);
  return {
    id: `forum-t${entry.topicId}`,
    symbol: source.symbol ?? DEFAULT_SYMBOL,
    title: cap(cleanForumTitle(entry.rawTitle), PORTAL_TEXT.title),
    status: entry.category || 'Fórum',
    preview: cap(
      excerpt || (entry.author ? `por ${entry.author}` : 'Sem prévia.'),
      PORTAL_TEXT.preview
    ),
    copy: cap(excerpt ? `${excerpt}\n\n${last}` : last, PORTAL_TEXT.copy),
    href: entry.path,
    ...(image && { image }),
  };
}

export function newsFromEntry(
  entry: IForumTopicEntry,
  source: IPortalAutoSource
): IPortalNews {
  const excerpt = cleanForumExcerpt(entry.excerpt);
  const by = entry.author ? `Publicado por ${entry.author}.` : '';
  const image = pickImage(source, entry.topicId);
  return {
    id: `forum-t${entry.topicId}`,
    date: formatFeedDate(entry.lastPostAt),
    title: cap(cleanForumTitle(entry.rawTitle), PORTAL_TEXT.title),
    copy: cap(
      [excerpt, by].filter(Boolean).join('\n\n') || 'Sem prévia.',
      PORTAL_TEXT.copy
    ),
    href: entry.path,
    ...(image && { image }),
  };
}

/** "dd/mm/aaaa às HH:mm" in GMT-3, formatted on the server (no hydration drift). */
export const formatFeedDateTime = (iso: string) => {
  const date = new Date(iso);
  return `${dateFormat.format(date)} às ${timeFormat.format(date)}`;
};

export function spotlightPostFromEntry(
  entry: IForumTopicEntry
): IPortalSpotlightPost {
  return {
    id: `forum-t${entry.topicId}`,
    title: cap(cleanForumTitle(entry.rawTitle), PORTAL_TEXT.title),
    href: entry.path,
    author: entry.author,
    category: entry.category || 'Fórum',
    when: formatFeedDateTime(entry.lastPostAt),
  };
}

/**
 * Topics the spotlight's recent list shows on the home: the pair count when the
 * block shares its row (half width), the single count otherwise. Shared by the
 * home and the editor so both name the same number.
 */
export function spotlightHomeLimit(
  recent: Pick<IPortalSpotlightBlock['recent'], 'limit' | 'pairLimit'>,
  inPair: boolean
): number {
  if (inPair) return recent.pairLimit ?? PORTAL_SPOTLIGHT.pairDefault;
  return recent.limit;
}

function applySpotlight(
  block: IPortalSpotlightBlock,
  kind: IPortalRow['kind'],
  snapshots: PortalFeedSnapshots
): IPortalSpotlightBlock {
  const { recent } = block;
  if (!recent.show) return block;
  const snapshot = snapshots[recent.feed];
  if (
    !snapshot ||
    !PORTAL_FEEDS[recent.feed].blockTypes.includes('spotlight')
  ) {
    return block;
  }
  const hidden = new Set(recent.exclude);
  // A pair row is half width: it shows its own (smaller) count.
  const limit = spotlightHomeLimit(recent, kind === 'pair');
  const posts = snapshot.entries
    .filter((entry) => !hidden.has(entry.topicId))
    .slice(0, limit)
    .map(spotlightPostFromEntry);
  return { ...block, recent: { ...recent, posts } };
}

/**
 * Attaches the online snapshot to an online block, cut to what the block shows:
 * the counts at the top always stay; a part switched off carries nothing (its
 * names never reach the page) and "online now" is cut to `limit`. No snapshot
 * leaves the block as is (the block then shows "no data").
 */
function applyOnline(
  block: IPortalOnlineBlock,
  online: IForumOnlineSnapshot | null | undefined
): IPortalOnlineBlock {
  if (!online) return block;
  const { show } = block;
  const snapshot: IForumOnlineSnapshot = {
    ...online,
    now: show.now ? online.now.slice(0, block.limit) : [],
    last24h: show.last24h ? online.last24h : [],
    record: show.record ? online.record : null,
    members: show.totals ? online.members : null,
    posts: show.totals ? online.posts : null,
  };
  return { ...block, snapshot };
}

function applyToBlock(
  block: IPortalBlock,
  kind: IPortalRow['kind'],
  snapshots: PortalFeedSnapshots,
  online: IForumOnlineSnapshot | null | undefined
): IPortalBlock {
  if (block.type === 'online') return applyOnline(block, online);
  if (block.type === 'spotlight') return applySpotlight(block, kind, snapshots);
  if (
    (block.type !== 'quests' && block.type !== 'news') ||
    block.source.mode !== 'auto'
  ) {
    return block;
  }
  const source = block.source;
  const feed = PORTAL_FEEDS[source.feed];
  const snapshot = snapshots[source.feed];
  if (!snapshot || !feed.blockTypes.includes(block.type)) return block;
  const hidden = new Set(source.exclude);
  const entries = snapshot.entries
    .filter((entry) => !hidden.has(entry.topicId))
    .slice(0, source.limit);
  // Nothing usable: the manual items are the reserve.
  if (entries.length === 0) return block;
  return block.type === 'quests'
    ? { ...block, items: entries.map((e) => questFromEntry(e, source)) }
    : { ...block, items: entries.map((e) => newsFromEntry(e, source)) };
}

/**
 * The content with automatic blocks filled from the snapshots (new object; the
 * input is untouched). The online snapshot comes apart from the feeds: it is
 * not a feed, it is read from the forum home page.
 */
export function applyPortalFeeds(
  content: IPortalContent,
  snapshots: PortalFeedSnapshots,
  online?: IForumOnlineSnapshot | null
): IPortalContent {
  let changed = false;
  const rows = content.rows.map((row) => {
    let rowChanged = false;
    const blocks = row.blocks.map((block) => {
      if (!block) return block;
      const next = applyToBlock(block, row.kind, snapshots, online);
      if (next !== block) rowChanged = true;
      return next;
    });
    if (rowChanged) changed = true;
    return rowChanged ? { ...row, blocks } : row;
  });
  return changed ? { ...content, rows } : content;
}

/** Feeds the automatic blocks of a content follow (each once). */
export function collectFeedKeys(content: IPortalContent) {
  const keys = new Set<IPortalAutoSource['feed']>();
  for (const row of content.rows) {
    for (const block of row.blocks) {
      if (
        block &&
        (block.type === 'quests' || block.type === 'news') &&
        block.source.mode === 'auto'
      ) {
        keys.add(block.source.feed);
      } else if (block?.type === 'spotlight' && block.recent.show) {
        keys.add(block.recent.feed);
      }
    }
  }
  return [...keys];
}

/** Whether the content has an online block (only then the home reads the forum's online page). */
export const hasOnlineBlock = (content: IPortalContent) =>
  content.rows.some((row) =>
    row.blocks.some((block) => block?.type === 'online')
  );
