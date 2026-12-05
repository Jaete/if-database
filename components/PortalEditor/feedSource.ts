// Pure rules of the forum-fed blocks in the panel: the defaults of the
// automatic origin, the summary shown in the tree, hiding a topic and what the
// "Agora no fórum" list shows. Nothing here touches the network or React.
import type {
  IPortalAutoSource,
  IPortalBlock,
  IPortalContent,
  IPortalNewsBlock,
  IPortalQuestsBlock,
  PortalFeedKey,
} from '@/db/portal/portal';
import {
  applyPortalFeeds,
  formatFeedDate,
  spotlightHomeLimit,
} from '@/lib/portalFeedApply';
import {
  PORTAL_FEED_LIMITS,
  type IForumTopicEntry,
  type IPortalFeedSnapshot,
} from '@/lib/portalFeeds';
import { PORTAL_SCROLL_AFTER } from '@/lib/portalLimits';
import { normalizePath } from './paths';

export type FeedBlock = IPortalQuestsBlock | IPortalNewsBlock;

/** Only these two block types can follow the forum. */
export const isFeedBlock = (block: IPortalBlock): block is FeedBlock =>
  block.type === 'quests' || block.type === 'news';

/** The feed each type follows. */
export const FEED_OF: Record<FeedBlock['type'], PortalFeedKey> = {
  quests: 'recentes',
  news: 'noticias',
};

/** Title of a block created as automatic. */
export const AUTO_TITLES: Record<FeedBlock['type'], string> = {
  quests: 'Últimas postagens',
  news: 'Notícias',
};

/** What "Automático" writes the first time: the feed, 10 topics, nothing hidden. */
export function autoSourceFor(block: FeedBlock): IPortalAutoSource {
  const symbol =
    block.type === 'quests'
      ? block.heading.icon.trim() || undefined
      : undefined;
  return {
    mode: 'auto',
    feed: FEED_OF[block.type],
    limit: PORTAL_FEED_LIMITS.limit.default,
    exclude: [],
    images: [],
    ...(symbol !== undefined && { symbol }),
  };
}

/** A new block born automatic: its own title, 10 topics, shortcuts on (quests). */
export function asAutoBlock<T extends FeedBlock>(block: T): T {
  const title = AUTO_TITLES[block.type];
  return {
    ...block,
    heading: { ...block.heading, title, indexTitle: title },
    ...(block.type === 'quests' && { shortcuts: ['mine', 'unanswered'] }),
    source: autoSourceFor(block),
  };
}

/**
 * The rows of an automatic quests block show the block's own icon: keep
 * `source.symbol` in step after an edit of the origin, the symbol or the icon.
 * Same object when nothing changes.
 */
export function syncAutoSymbol(
  content: IPortalContent,
  path: string
): IPortalContent {
  const at =
    /^rows\.(\d+)\.blocks\.(\d+)\.(source\.mode|source\.symbol|heading\.icon)$/.exec(
      normalizePath(path)
    );
  if (!at) return content;
  const [, rowIndex, side] = at;
  const row = content.rows[Number(rowIndex)];
  const block = row?.blocks[Number(side)];
  if (!block || block.type !== 'quests' || block.source.mode !== 'auto') {
    return content;
  }
  const symbol = block.heading.icon.trim() || undefined;
  if (block.source.symbol === symbol) return content;
  const source = { ...block.source };
  if (symbol === undefined) delete source.symbol;
  else source.symbol = symbol;
  const blocks = [...row.blocks];
  blocks[Number(side)] = { ...block, source };
  const rows = [...content.rows];
  rows[Number(rowIndex)] = { ...row, blocks: blocks as typeof row.blocks };
  return { ...content, rows };
}

export interface IBlockOrigin {
  mode: 'manual' | 'auto';
  /** Badge in the block card: "Manual" / "Automático · fórum". */
  tag: string;
  /** Second line of the tree node. */
  summary: string;
}

/**
 * Origin of a block, for the tree and the card header; null if it has none.
 * `inPair`: the block shares its row, so the spotlight shows its pair count.
 */
export function originOf(
  block: IPortalBlock,
  inPair = false
): IBlockOrigin | null {
  if (block.type === 'spotlight') {
    const parts: string[] = [];
    if (block.plot.show) parts.push('Trama');
    if (block.recent.show) {
      const shown = spotlightHomeLimit(block.recent, inPair);
      parts.push(`fórum (${shown})`);
    }
    if (block.ads.show) {
      const n = block.items.length;
      parts.push(`${n} ${n === 1 ? 'anúncio' : 'anúncios'}`);
    }
    return {
      mode: block.recent.show ? 'auto' : 'manual',
      tag: block.recent.show ? 'Com fórum' : 'Manual',
      summary: parts.length > 0 ? parts.join(' · ') : 'Tudo desligado',
    };
  }
  if (!isFeedBlock(block)) return null;
  if (block.source.mode === 'auto') {
    return {
      mode: 'auto',
      tag: 'Automático · fórum',
      summary: `Automático · até ${block.source.limit} do fórum`,
    };
  }
  const n = block.items.length;
  return {
    mode: 'manual',
    tag: 'Manual',
    summary: `Manual · ${n} ${n === 1 ? 'item' : 'itens'}`,
  };
}

/** Adds the topic to the hidden ones, or takes it out. Unchanged at the cap. */
export function toggleExclude(
  exclude: readonly number[],
  topicId: number
): number[] {
  if (exclude.includes(topicId)) return exclude.filter((id) => id !== topicId);
  if (exclude.length >= PORTAL_FEED_LIMITS.exclude.max) return [...exclude];
  return [...exclude, topicId];
}

/** Ids of the forum topics the block would show on the home right now. */
export function includedTopicIds(
  content: IPortalContent,
  blockId: string,
  snapshot: IPortalFeedSnapshot
): Set<number> {
  const applied = applyPortalFeeds(content, { [snapshot.feed]: snapshot });
  const ids = new Set<number>();
  for (const row of applied.rows) {
    for (const block of row.blocks) {
      if (!block || block.id !== blockId) continue;
      if (block.type === 'spotlight') {
        for (const post of block.recent.posts ?? []) {
          const topic = /^forum-t(\d+)$/.exec(post.id);
          if (topic) ids.add(Number(topic[1]));
        }
        continue;
      }
      if (!isFeedBlock(block)) continue;
      for (const item of block.items) {
        const topic = /^forum-t(\d+)$/.exec(item.id);
        if (topic) ids.add(Number(topic[1]));
      }
    }
  }
  return ids;
}

export interface IFeedRow {
  entry: IForumTopicEntry;
  hidden: boolean;
}

export interface IFeedView {
  /** Hidden topics and the ones the block takes, in feed order. */
  rows: IFeedRow[];
  /** Not hidden, but past the quantity: they do not appear. */
  rest: IForumTopicEntry[];
  /** Index in `rows` where "só em Ver todas" starts; null when it does not. */
  cutAt: number | null;
  shown: number;
  hiddenCount: number;
}

/** Splits the feed the way the list draws it. */
export function feedView(
  entries: readonly IForumTopicEntry[],
  exclude: readonly number[],
  included: ReadonlySet<number>,
  homeCount: number
): IFeedView {
  const rows: IFeedRow[] = [];
  const rest: IForumTopicEntry[] = [];
  let cutAt: number | null = null;
  let shown = 0;
  let hiddenCount = 0;
  for (const entry of entries) {
    const hidden = exclude.includes(entry.topicId);
    if (hidden) {
      hiddenCount += 1;
      rows.push({ entry, hidden });
    } else if (included.has(entry.topicId)) {
      if (shown === homeCount) cutAt = rows.length;
      shown += 1;
      rows.push({ entry, hidden });
    } else {
      rest.push(entry);
    }
  }
  return { rows, rest, cutAt, shown, hiddenCount };
}

const MINUTE = 60_000;

/** "agora há pouco", "há 4 min", "há 2 h", "há 3 dias". */
export function ageLabel(iso: string, now: number): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.max(0, Math.floor((now - time) / MINUTE));
  if (minutes < 1) return 'agora há pouco';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'ontem' : `há ${days} dias`;
}

/** Relative up to a month, then dd/mm/aaaa. */
export function topicWhen(iso: string, now: number): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  if (now - time > 30 * 24 * 60 * MINUTE) return formatFeedDate(iso);
  return ageLabel(iso, now);
}

/** What the home shows for a quantity: all of it, scrolling past 5. */
export function quantityNote(limit: number): string {
  return limit > PORTAL_SCROLL_AFTER
    ? `A home mostra os ${limit}; a lista rola dentro da seção a partir de ${PORTAL_SCROLL_AFTER + 1}.`
    : `A home mostra ${limit === 1 ? 'o' : 'os'} ${limit}.`;
}
