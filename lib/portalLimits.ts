// Single source of limits for the portal content: the validator and the CMS
// panel read the same numbers.

export const PORTAL_TEXT = {
  title: 80,
  subtitle: 120,
  label: 120,
  status: 120,
  preview: 240,
  copy: 1200,
  heroLine: 160,
  // Short display fields (icons, symbols, day/month, dates, names).
  short: 40,
} as const;

export const PORTAL_LIST_MAX = {
  nav: 12,
  socials: 6,
  steps: 20,
  regions: 20,
  quests: 20,
  news: 20,
  events: 20,
  characters: 20,
  topics: 20,
  mapItems: 8,
  heroLines: 2,
  footerQuote: 4,
  sections: 20,
  layout: 20,
} as const;

// Lists whose layout needs at least one entry.
export const PORTAL_LIST_MIN = {
  nav: 1,
  steps: 1,
  regions: 1,
  quests: 1,
  news: 1,
  events: 1,
  characters: 1,
  topics: 1,
  mapItems: 1,
  heroLines: 1,
  footerQuote: 1,
} as const;

// How many items of each list the home shows; the rest only in "Ver todas".
export const PORTAL_HOME_COUNTS = {
  steps: 3,
  regions: 4,
  quests: 3,
  news: 3,
  characters: 3,
  events: 3,
  topics: 5,
} as const;

// The ids that exist in components/Portal (section ids).
export const PORTAL_ANCHORS = [
  '#inicio',
  '#guia',
  '#mundo',
  '#aventuras',
  '#avisos',
  '#personagens',
  '#eventos',
  '#forum',
] as const;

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

export const PORTAL_BLOCK_TYPES = [
  'hero',
  'steps',
  'regions',
  'quests',
  'news',
  'characters',
  'events',
  'topics',
  'map',
] as const;

export const PORTAL_INDEX_KEYS = [
  'quests',
  'news',
  'roster',
  'agenda',
  'topics',
] as const;
