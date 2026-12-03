// Static content of the /embed/portal page. Plain interfaces (no Mongoose
// Document): in phase 1 the content lives in lib/portalContent.ts, in phase 2
// it becomes CMS data.
// TODO(phase 2): validate every `image` (must be a /portal/*.webp path or an
// allowed host) and every `href` (see resolvePortalHref) before accepting CMS input.

export type PortalTone =
  'oxblood' | 'slate' | 'forest' | 'steel' | 'indigo' | 'rust';

export type PortalIndexKey = 'quests' | 'news' | 'roster' | 'agenda' | 'topics';

export interface IPortalAction {
  label: string;
  href: string;
}

export interface IPortalNavItem {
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
  symbol: string;
  title: string;
  subtitle: string;
  copy: string;
  image: string;
  tone: PortalTone;
}

export interface IPortalQuest {
  symbol: string;
  title: string;
  status: string;
  copy: string;
  preview: string;
  image: string;
}

export interface IPortalNews {
  date: string;
  title: string;
  copy: string;
  image: string;
}

export interface IPortalEvent {
  day: string;
  month: string;
  title: string;
  subtitle: string;
  copy: string;
  image: string;
}

export interface IPortalCharacter {
  symbol: string;
  title: string;
  role: string;
  copy: string;
  image: string;
  tone?: PortalTone;
}

export interface IPortalTopic {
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
}

export interface IPortalSocial {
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

export interface IPortalContent {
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
