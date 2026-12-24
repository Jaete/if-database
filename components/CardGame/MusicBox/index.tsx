'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MusicBoxIcon } from '../../Icons';
import MusicBoxHandles from './handles';

interface IProps {
  playing: boolean;
  onToggle: () => void;
}

const MusicBox = ({ playing, onToggle }: IProps) => {
  const handles = useCssHandles(MusicBoxHandles);

  return (
    <button
      type="button"
      className={`${handles.cardGameMusicBox}${
        playing ? ` ${applyModifiers(handles.cardGameMusicBox, 'playing')}` : ''
      }`}
      aria-label="Caixa de música"
      aria-pressed={playing}
      title={playing ? 'Fechar a caixa de música' : 'Abrir a caixa de música'}
      onClick={onToggle}
    >
      <MusicBoxIcon className={handles.cardGameMusicBoxArt} />
    </button>
  );
};

export default MusicBox;
