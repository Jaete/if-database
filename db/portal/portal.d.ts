// Content of the /embed/portal page. Plain interfaces (no Mongoose Document).
// The seed lives in lib/portalContent.ts; the CMS stores it in the `portals`
// collection. Every list item carries a stable `id` (React key and editing
// handle). Validation of images and hrefs: lib/portalValidate.ts.

export type PortalTone =
  'oxblood' | 'slate' | 'forest' | 'steel' | 'indigo' | 'rust';

export interface IPortalAction {
  label: string;
  href: string;
}

export interface IPortalNavItem {
  id: string;
  label: string;
  href: string;
  icon: string;
  // When set, the item opens the dialog for `sections[section]` instead of navigating.
  section?: string;
}

export interface IPortalSection {
  title: string;
  copy: string;
  action: IPortalAction;
}

export interface IPortalStep {
  id: string;
  symbol: string;
  title: string;
  subtitle: string;
  copy: string;
  action: IPortalAction;
  image: string;
  // Vertical background position (%) of the card art; defaults per card variant.
  focusY?: number;
}

export interface IPortalRegion {
  id: string;
  symbol: string;
  title: string;
  subtitle: string;
  copy: string;
  image: string;
  tone: PortalTone;
}

export interface IPortalQuest {
  id: string;
  symbol: string;
  title: string;
  status: string;
  copy: string;
  preview: string;
  // Manual items always have one (the validator requires it); items derived
  // from a forum feed may have none (the row falls back to the symbol).
  image?: string;
  // Link of the forum topic; only items derived from a feed carry it.
  href?: string;
}

export interface IPortalNews {
  id: string;
  date: string;
  title: string;
  copy: string;
  // See IPortalQuest.image.
  image?: string;
  href?: string;
}

export interface IPortalEvent {
  id: string;
  day: string;
  month: string;
  title: string;
  subtitle: string;
  copy: string;
  image: string;
}

export interface IPortalCharacter {
  id: string;
  symbol: string;
  title: string;
  role: string;
  copy: string;
  image: string;
  tone?: PortalTone;
  // Reserved (player linking); nothing reads it yet.
  playerSlug?: string;
}

export interface IPortalTopic {
  id: string;
  icon: string;
  // Shown in the dialog (e.g. "Em jogo").
  category: string;
  // Shown in the list row (e.g. "On RPG").
  label: string;
  title: string;
  author: string;
  copy: string;
  replies: number;
  views: number;
  lastPoster: string;
  // Display text, not a date.
  lastWhen: string;
  // Reserved (forum feed); nothing reads them yet.
  forumTopicId?: number;
  href?: string | null;
}

export interface IPortalSocial {
  id: string;
  name: string;
  icon: string;
  // null = not registered yet (opens the "not registered" dialog).
  href: string | null;
}

export interface IPortalHeading {
  icon: string;
  title: string;
  action: string;
  // Title of the dialog opened by the heading button.
  indexTitle: string;
}

export interface IPortalFooter {
  image: string;
  quote: string[];
  communityTitle: string;
}

export type PortalBlockType =
  | 'steps'
  | 'regions'
  | 'quests'
  | 'news'
  | 'characters'
  | 'events'
  | 'topics'
  | 'map';

// Forum feeds a list block can follow (lib/portalFeeds.ts holds the table).
export type PortalFeedKey = 'recentes' | 'noticias';

// Fixed forum search links offered as buttons in the "quests" block.
export type PortalShortcut = 'mine' | 'unanswered';

export interface IPortalManualSource {
  mode: 'manual';
}

// Automatic: the items come from the forum (never stored); the block's own
// `items` stay as the fallback.
export interface IPortalAutoSource {
  mode: 'auto';
  feed: PortalFeedKey;
  // 1..20
  limit: number;
  // Forum topic ids hidden from the feed (<= 50, unique).
  exclude: number[];
  // Portal arts picked per topic (0..6); none = rows without a thumbnail.
  images?: string[];
  // Symbol of the rows ("quests" only).
  symbol?: string;
}

export type IPortalBlockSource = IPortalManualSource | IPortalAutoSource;

export interface IPortalStepsBlock {
  id: string;
  type: 'steps';
  source: IPortalBlockSource;
  title: string;
  label: string;
  items: IPortalStep[];
}

export interface IPortalRegionsBlock {
  id: string;
  type: 'regions';
  source: IPortalBlockSource;
  title: string;
  label: string;
  items: IPortalRegion[];
}

export interface IPortalQuestsBlock {
  id: string;
  type: 'quests';
  source: IPortalBlockSource;
  heading: IPortalHeading;
  // Buttons under the list; absent = none.
  shortcuts?: PortalShortcut[];
  items: IPortalQuest[];
}

export interface IPortalNewsBlock {
  id: string;
  type: 'news';
  source: IPortalBlockSource;
  heading: IPortalHeading;
  items: IPortalNews[];
}

export interface IPortalEventsBlock {
  id: string;
  type: 'events';
  source: IPortalBlockSource;
  heading: IPortalHeading;
  items: IPortalEvent[];
}

export interface IPortalTopicsBlock {
  id: string;
  type: 'topics';
  source: IPortalBlockSource;
  heading: IPortalHeading;
  items: IPortalTopic[];
}

export interface IPortalCharactersBlock {
  id: string;
  type: 'characters';
  source: IPortalBlockSource;
  heading: IPortalHeading;
  label: string;
  items: IPortalCharacter[];
}

export interface IPortalMapBlock {
  id: string;
  type: 'map';
  image: string;
  eyebrow: string;
  title: string;
  items: string[];
  action: IPortalAction;
}

export type IPortalListBlock =
  | IPortalStepsBlock
  | IPortalRegionsBlock
  | IPortalQuestsBlock
  | IPortalNewsBlock
  | IPortalEventsBlock
  | IPortalTopicsBlock
  | IPortalCharactersBlock;

export type IPortalBlock = IPortalListBlock | IPortalMapBlock;

export interface IPortalRow {
  id: string;
  kind: 'single' | 'pair';
  // single = 1 block, pair = 2; null only in the editor state (an empty slot).
  blocks: (IPortalBlock | null)[];
}

export interface IPortalContent {
  schemaVersion: 2;
  logo: string;
  eyebrow: string;
  hero: { image: string; label: string; lines: string[] };
  nav: IPortalNavItem[];
  sections: Record<string, IPortalSection>;
  rows: IPortalRow[];
  footer: IPortalFooter;
  socials: IPortalSocial[];
}

// What the detail dialog shows.
export interface IPortalDetail {
  label: string;
  title: string;
  copy?: string;
  action?: IPortalAction;
}

export interface IPortalIndexItem {
  name: string;
  subtitle: string;
  copy: string;
  // Link shown in the detail (items derived from the forum).
  action?: IPortalAction;
}

export interface IPortalIndex {
  title: string;
  items: IPortalIndexItem[];
}

// Stored document (collection `portals`, one per key; only 'main' in use).
export interface IPortalEditor {
  username: string;
  addedBy: string;
  addedAt: Date;
}

export interface IPortalDoc {
  key: string;
  // Both hold an IPortalContent validated by lib/portalValidate.ts.
  draft: IPortalContent;
  published: IPortalContent;
  rev: number;
  draftUpdatedBy?: string;
  draftUpdatedAt?: Date;
  publishedBy?: string;
  publishedAt?: Date;
  publishedRev: number;
  editors: IPortalEditor[];
}

export type PortalRevisionAction = 'publish' | 'restore';

export interface IPortalRevision {
  portalKey: string;
  at: Date;
  by: string;
  action: PortalRevisionAction;
  content: IPortalContent;
  rev: number;
}
