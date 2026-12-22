'use client';

import type { IAdventureWatcherView } from '@/services/adventure.service';
import { useCssHandles } from '@/hooks/useCssHandles';
import AdventureWatcherNoteHandles from './handles';
import '@/styles/components/adventureWatcherNote.scss';

interface IProps {
  watchers?: IAdventureWatcherView[];
}

/** Says, on the reward screens, why some players are not listed. */
const AdventureWatcherNote = ({ watchers }: IProps) => {
  const handles = useCssHandles(AdventureWatcherNoteHandles);
  if (!watchers?.length) return null;
  return (
    <p className={handles.adventureWatcherNote}>
      Sem ficha, ficam fora de XP e itens (só recebem avisos):{' '}
      {watchers.map((w) => w.username).join(', ')}.
    </p>
  );
};

export default AdventureWatcherNote;
