// Shape of the personal blocks of the home screen. Types only: shared by the
// server query and the client components.
import type { PlayerStatus } from './creation';
import type { IAdventureTurn } from './adventureTurn';

export interface IHomeSheet {
  slug: string;
  name: string;
  race?: string;
  class?: string;
  level?: number;
  image?: string;
  status?: PlayerStatus;
  /** Whether /players shows this sheet to the viewer. */
  linked: boolean;
  /** `needed` is null at the level cap. */
  xp: { into: number; needed: number | null; earned: number } | null;
}

export interface IHomeAdventure extends IAdventureTurn {
  topicId: number;
  title: string;
  narrator?: string;
  url: string;
}

export interface IHomeQueuedSheet {
  slug: string;
  name: string;
  race?: string;
  class?: string;
  image?: string;
  owner?: string;
  submittedAt?: string;
}

export interface IHomeRace {
  slug: string;
  name: string;
  image: string;
}

/** Each block is null when its query failed (or does not apply). */
export interface IHomeSummary {
  /** Who it was built for: the client shows nothing to anyone else. */
  owner: { username: string; forumUserId: number | null };
  sheets: { featured: IHomeSheet | null; more: number } | null;
  adventures: IHomeAdventure[] | null;
  queue: { items: IHomeQueuedSheet[]; more: number } | null;
  /** Only for someone without a sheet. */
  races: IHomeRace[] | null;
  /** Entries per section, keyed by href. */
  counts: Record<string, number>;
}
