// Pure: turns forum feed snapshots into the items an automatic block renders.
// Nothing here is stored; the block's own `items` stay as the fallback.
import type {
  IPortalAutoSource,
  IPortalBlock,
  IPortalContent,
  IPortalNews,
  IPortalQuest,
} from '../db/portal/portal';
import { cleanForumExcerpt, cleanForumTitle } from './forumRss';
import {
  PORTAL_FEEDS,
  type IForumTopicEntry,
  type PortalFeedSnapshots,
} from './portalFeeds';
import { PORTAL_TEXT } from './portalLimits';

const DEFAULT_SYMBOL = '⚔';

const cap = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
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

function applyToBlock(
  block: IPortalBlock,
  snapshots: PortalFeedSnapshots
): IPortalBlock {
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

/** The content with automatic blocks filled from the snapshots (new object; the input is untouched). */
export function applyPortalFeeds(
  content: IPortalContent,
  snapshots: PortalFeedSnapshots
): IPortalContent {
  let changed = false;
  const rows = content.rows.map((row) => {
    let rowChanged = false;
    const blocks = row.blocks.map((block) => {
      if (!block) return block;
      const next = applyToBlock(block, snapshots);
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
      }
    }
  }
  return [...keys];
}
