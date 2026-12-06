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
  // `login`: only makes sense for a visitor logged in on the forum.
  { label: string; href: string; login?: true }
> = {
  mine: {
    label: 'Encontrar minhas mensagens',
    href: '/search?search_id=egosearch',
    login: true,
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

/** The shortcuts to show: login-only ones need a visitor known to be logged in. */
export const visibleShortcuts = (
  keys: readonly PortalShortcut[],
  loggedIn: boolean | null
): PortalShortcut[] =>
  keys.filter((key) => loggedIn === true || !PORTAL_SHORTCUTS[key].login);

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

// What GET /api/portal/feeds accepts: a forum feed or the online snapshot
// (which is not a feed: it is read from the forum home page).
export type PortalPanelFeed = PortalFeedKey | 'online';

export type PortalFeedsQuery =
  | { ok: true; feed: PortalPanelFeed; refresh: boolean }
  | { ok: false; error: string };

/** Validates the query string of GET /api/portal/feeds (pure, so it is tested). */
export function parseFeedsQuery(params: URLSearchParams): PortalFeedsQuery {
  for (const name of params.keys()) {
    if (name !== 'feed' && name !== 'refresh') {
      return { ok: false, error: 'Pedido inválido' };
    }
  }
  const feed = params.get('feed');
  if (feed !== 'online' && !isPortalFeedKey(feed)) {
    return {
      ok: false,
      error: `Use feed=${[...Object.keys(PORTAL_FEEDS), 'online'].join('|')}`,
    };
  }
  return { ok: true, feed, refresh: params.get('refresh') === '1' };
}
