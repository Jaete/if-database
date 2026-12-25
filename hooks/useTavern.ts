'use client';

import { createContext, useContext } from 'react';

/**
 * Where the tavern screens are running. The app uses the default; the forum
 * embed provides its own (components/TavernEmbed).
 */
export interface ITavern {
  /** Root of the tavern routes: every link between its screens starts here. */
  base: string;
  /** Inside the forum's iframe: no history entries, identity from the forum. */
  embed: boolean;
  /** Embed only: the identified forum account; null means guest. */
  forumUserId: number | null;
  /** Embed only: runs the forum identification again. */
  identify?: () => void;
}

export const TavernContext = createContext<ITavern>({
  base: '/taverna',
  embed: false,
  forumUserId: null,
});

export const useTavern = () => useContext(TavernContext);
