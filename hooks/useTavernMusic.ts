'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { SILENT, tavernMusic, type TTavernGame } from '@/lib/tavernMusic';

export const useTavernMusic = () =>
  useSyncExternalStore(
    tavernMusic.subscribe,
    tavernMusic.getState,
    () => SILENT
  );

/** Tells the player when a match of `game` is on screen, its end included. */
export const useTavernMatch = (game: TTavernGame, running: boolean) => {
  useEffect(() => {
    if (!running) return;
    tavernMusic.setMatch(game);
    return () => tavernMusic.setMatch(null);
  }, [game, running]);
};
