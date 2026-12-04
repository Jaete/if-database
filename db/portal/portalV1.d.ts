// Frozen schemaVersion 1 shape of the portal content. Only the v1 -> v2
// migration (lib/portalMigrate.ts) and its fixture read it.
import type {
  IPortalCharacter,
  IPortalEvent,
  IPortalFooter,
  IPortalHeading,
  IPortalNavItem,
  IPortalNews,
  IPortalQuest,
  IPortalRegion,
  IPortalSection,
  IPortalSocial,
  IPortalStep,
  IPortalTopic,
  IPortalAction,
} from './portal';

export type PortalIndexKey = 'quests' | 'news' | 'roster' | 'agenda' | 'topics';

export interface IPortalMapV1 {
  image: string;
  eyebrow: string;
  title: string;
  items: string[];
  action: IPortalAction;
}

export interface IPortalContentV1 {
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
  map: IPortalMapV1;
  footer: IPortalFooter;
  socials: IPortalSocial[];
  layout: { id: string; type: string; enabled: boolean }[];
  feeds?: { characters: { mode: 'manual' }; topics: { mode: 'manual' } };
}
