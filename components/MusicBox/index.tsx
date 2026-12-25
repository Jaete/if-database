'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useTavernMusic } from '@/hooks/useTavernMusic';
import { tavernMusic } from '@/lib/tavernMusic';
import { MusicBoxIcon } from '../Icons';
import MusicBoxHandles from './handles';
import '@/styles/components/musicBox.scss';

/** The tavern's music switch; absent when there is nothing to play. */
const MusicBox = () => {
  const handles = useCssHandles(MusicBoxHandles);
  const { available, playing } = useTavernMusic();

  if (!available) return null;
  return (
    <button
      type="button"
      className={`${handles.musicBox}${
        playing ? ` ${applyModifiers(handles.musicBox, 'playing')}` : ''
      }`}
      aria-label="Caixa de música"
      aria-pressed={playing}
      title={playing ? 'Fechar a caixa de música' : 'Abrir a caixa de música'}
      data-tavern-music
      onClick={tavernMusic.toggle}
    >
      <MusicBoxIcon className={handles.musicBoxArt} />
    </button>
  );
};

export default MusicBox;
