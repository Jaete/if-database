// Content of the /embed/portal page. Plain interfaces (no Mongoose Document).
// The seed lives in lib/portalContent.ts; the CMS stores it in the `portals`
// collection. Every list item carries a stable `id` (React key and editing
// handle). Validation of images and hrefs: lib/portalValidate.ts.

export type PortalTone =
  'oxblood' | 'slate' | 'forest' | 'steel' | 'indigo' | 'rust';

export type PortalIndexKey = 'quests' | 'news' | 'roster' | 'agenda' | 'topics';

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
  image: string;
}

export interface IPortalNews {
  id: string;
  date: string;
  title: string;
  copy: string;
  image: string;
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

export interface IPortalMap {
  image: string;
  eyebrow: string;
  title: string;
  items: string[];
  action: IPortalAction;
}

export interface IPortalFooter {
  image: string;
  quote: string[];
  communityTitle: string;
}

export type PortalBlockType =
  | 'hero'
  | 'steps'
  | 'regions'
  | 'quests'
  | 'news'
  | 'characters'
  | 'events'
  | 'topics'
  | 'map';

// Prepared for future configurable sections; the render does not read it yet.
export interface IPortalLayoutBlock {
  id: string;
  type: PortalBlockType;
  enabled: boolean;
}

export interface IPortalContent {
  schemaVersion: 1;
  logo: string;
  eyebrow: string;
  hero: { image: string; label: string; lines: string[] };
  journeyTitle: string;
  worldTitle: string;
  labels: { steps: string; regions: string; characters: string };
  nav: IPortalNavItem[];
  sections: Record<string, IPortalSection>;
  headings: Record<PortalIndexKey, IPortalHeading>;
  steps: IPortalStep[];
  regions: IPortalRegion[];
  quests: IPortalQuest[];
  news: IPortalNews[];
  events: IPortalEvent[];
  characters: IPortalCharacter[];
  topics: IPortalTopic[];
  map: IPortalMap;
  footer: IPortalFooter;
  socials: IPortalSocial[];
  layout: IPortalLayoutBlock[];
  // Reserved (automatic feeds); nothing reads it yet.
  feeds?: { characters: { mode: 'manual' }; topics: { mode: 'manual' } };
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
