// Single source of limits for the portal content: the validator and the CMS
// panel read the same numbers.

export const PORTAL_TEXT = {
  title: 80,
  subtitle: 120,
  label: 120,
  status: 120,
  preview: 240,
  copy: 1200,
  // Spotlight plot text (several paragraphs).
  plot: 2000,
  heroLine: 160,
  // Short display fields (icons, symbols, day/month, dates, names).
  short: 40,
} as const;

// Blocks and rows have no count limit: the cap is the size of the JSON
// (PORTAL_JSON_MAX). A home has at least PORTAL_ROWS_MIN row.
export const PORTAL_ROWS_MIN = 1;

export const PORTAL_LIST_MAX = {
  nav: 12,
  socials: 6,
  mapItems: 8,
  heroLines: 2,
  footerQuote: 4,
  sections: 20,
} as const;

// Lists whose layout needs at least one entry.
export const PORTAL_LIST_MIN = {
  nav: 1,
  mapItems: 1,
  heroLines: 1,
  footerQuote: 1,
} as const;

// Items per list block (steps, regions, quests, news, events, characters, topics).
export const PORTAL_BLOCK_ITEMS = { min: 1, max: 20 } as const;

// How many items of each list block the home shows; the rest only in "Ver todas".
export const PORTAL_HOME_COUNTS = {
  steps: 3,
  regions: 4,
  quests: 3,
  news: 3,
  characters: 3,
  events: 3,
  topics: 5,
} as const;

// An automatic list shows all its items on the home; past this many rows the
// list scrolls inside the section instead of growing the page.
export const PORTAL_SCROLL_AFTER = 5;

// The online block's 24 h name list scrolls inside past this many names.
export const PORTAL_ONLINE_SCROLL_AFTER = 24;

// "Mesa da trama" block. The recent-posts counts reuse PORTAL_FEED_LIMITS.limit
// (1..20); these are only the defaults.
export const PORTAL_SPOTLIGHT = {
  slides: { max: 10 },
  recentDefault: 8,
  // Rows shown when the block sits in a pair row (half width).
  pairDefault: 3,
} as const;

// "Quem está no fórum" block: names listed in "online now" (the reader keeps
// at most FORUM_ONLINE_LIMITS.names of each list).
export const PORTAL_ONLINE = {
  limit: { min: 1, max: 50, default: 20 },
} as const;

export const PORTAL_BLOCK_TYPES = [
  'steps',
  'regions',
  'quests',
  'news',
  'characters',
  'events',
  'topics',
  'map',
  'spotlight',
  'online',
] as const;

// Block ids double as DOM ids and as `#anchor` targets.
export const PORTAL_BLOCK_ID = /^[a-z][a-z0-9-]{0,31}$/;
export const PORTAL_ROW_ID = /^[a-z][a-z0-9-]{0,31}$/;
// Ids the page already uses (the page root, nav, hero title, dialog title).
export const PORTAL_RESERVED_IDS = [
  'inicio',
  'nav',
  'titulo',
  'portal-detail-title',
] as const;
// Always-valid anchor; block ids are added dynamically.
export const PORTAL_ROOT_ANCHOR = '#inicio';

// Files in public/portal that may be referenced as art.
export const PORTAL_ART_FILES = [
  'amazonas',
  'bandit',
  'book',
  'festival',
  'footer',
  'hero',
  'isekai-logo',
  'kael',
  'knight',
  'lirien',
  'luvret',
  'map',
  'rift',
  'ruin',
  'sykar',
  'tournament',
  'torre',
  'trail',
  'zafira',
].map((name) => `/portal/${name}.webp`);

export const PORTAL_JSON_MAX = 200 * 1024;

export const PORTAL_REVISIONS_KEEP = 30;

export const PORTAL_TONES = [
  'oxblood',
  'slate',
  'forest',
  'steel',
  'indigo',
  'rust',
] as const;

export const PORTAL_JSON_KB = 200;

/** Size in bytes of the JSON the portal would store; null if not serializable. */
export function measurePortalJson(content: unknown): number | null {
  try {
    const json = JSON.stringify(content);
    return json === undefined ? 0 : new TextEncoder().encode(json).length;
  } catch {
    return null;
  }
}

export const portalJsonKb = (bytes: number) => Math.ceil(bytes / 1024);

export const portalSizeMessage = (bytes: number) =>
  `A home passou de ${PORTAL_JSON_KB} KB (agora: ${portalJsonKb(bytes)} KB). Remova blocos ou itens, ou encurte textos.`;
