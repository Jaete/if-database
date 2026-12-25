'use client';

import { useEffect } from 'react';
import { tavernMusic, type TMusicTracks } from '@/lib/tavernMusic';

interface IProps {
  tracks: TMusicTracks;
}

/**
 * Lives in the tavern's layouts: the music lasts while they do, and waits for
 * the player's first gesture.
 */
const TavernMusic = ({ tracks }: IProps) => {
  useEffect(() => {
    const gesture = (event: Event) => {
      // The music box handles its own clicks.
      const target = event.target as Element | null;
      if (target?.closest?.('[data-tavern-music]')) return;
      tavernMusic.unlock();
    };
    window.addEventListener('click', gesture, true);
    window.addEventListener('keydown', gesture, true);
    tavernMusic.open(tracks, navigator.userActivation?.hasBeenActive);
    return () => {
      window.removeEventListener('click', gesture, true);
      window.removeEventListener('keydown', gesture, true);
      tavernMusic.close();
    };
  }, [tracks]);

  return null;
};

export default TavernMusic;
