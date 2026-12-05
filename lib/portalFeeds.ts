// Forum feeds the portal can follow, plus the fixed shortcut links. Safe for
// the client: no fetching here (services/forumFeed.service.ts does that).
import type { PortalFeedKey, PortalShortcut } from '../db/portal/portal';

// The URL of a feed is never read from content or from a client: the origin
// comes from FORUM_ORIGIN and the path from this table.
export const PORTAL_FEEDS: Record<
  PortalFeedKey,
  {
    label: string;
    path: string;
    blockTypes: readonly ('quests' | 'news' | 'spotlight')[];
  }
> = {
  // The 20 topics with the most recent activity, every public forum.
  recentes: {
    label: 'Últimas postagens do fórum',
    path: '/rss',
    blockTypes: ['quests', 'spotlight'],
  },
  // Forum "Notícias" (f22).
  noticias: {
    label: 'Fórum Notícias',
    path: '/rss?f=22',
    blockTypes: ['news'],
  },
};

export const PORTAL_FEED_KEYS = Object.keys(PORTAL_FEEDS) as PortalFeedKey[];

export const isPortalFeedKey = (v: unknown): v is PortalFeedKey =>
  typeof v === 'string' && Object.hasOwn(PORTAL_FEEDS, v);

export const PORTAL_FEED_LIMITS = {
  limit: { min: 1, max: 20, default: 10 },
  exclude: { max: 50 },
  images: { max: 6 },
  // Most entries one feed response may yield.
  entries: 50,
} as const;

// Search links for the logged-in forum user to click; the server never
// requests them (robots.txt disallows /search for crawlers).
export const PORTAL_SHORTCUTS: Record<
  PortalShortcut,
  { label: string; href: string }
> = {
  mine: {
    label: 'Encontrar minhas mensagens',
    href: '/search?search_id=egosearch',
  },
  unanswered: {
    label: 'Tópicos sem resposta',
    href: '/search?search_id=unanswered',
  },
};

export const PORTAL_SHORTCUT_KEYS = Object.keys(
  PORTAL_SHORTCUTS
) as PortalShortcut[];

export const isPortalShortcut = (v: unknown): v is PortalShortcut =>
  typeof v === 'string' && Object.hasOwn(PORTAL_SHORTCUTS, v);

// One topic as the feed gives it, already sanitised.
export interface IForumTopicEntry {
  topicId: number;
  // Rebuilt from id + slug: `/t316-slug`. Never a raw feed URL.
  path: string;
  rawTitle: string;
  author: string;
  // Forum (region) name.
  category: string;
  excerpt: string;
  // ISO date of the last message.
  lastPostAt: string;
}

export interface IPortalFeedSnapshot {
  feed: PortalFeedKey;
  entries: IForumTopicEntry[];
  // ISO date of the fetch.
  fetchedAt: string;
}

export type PortalFeedSnapshots = Partial<
  Record<PortalFeedKey, IPortalFeedSnapshot | null>
>;
