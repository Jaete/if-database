'use client';

import { useEffect, useState } from 'react';
import type { IOpponent } from '@/lib/diceGame/opponents';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useTavern } from '@/hooks/useTavern';
import { tavernAccountHeaders } from '@/lib/tavernAccount';
import DiceGame from '../../DiceGame';
import TavernEmbedHandles from '../handles';

interface ISeats {
  /** Account the seats were loaded for. */
  forumUserId: number | null;
  player: { name: string; image?: string };
  rivals: IOpponent[];
}

/** The dice table of the embed: player and rivals follow the forum account. */
const DiceTable = () => {
  const handles = useCssHandles(TavernEmbedHandles);
  const { forumUserId } = useTavern();
  const [seats, setSeats] = useState<ISeats | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/embed/taverna/player', {
          cache: 'no-store',
          headers: tavernAccountHeaders(forumUserId),
          signal: abort.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const { player, rivals } = await response.json();
        setSeats({ forumUserId, player, rivals });
      } catch {
        // The hooded one still plays.
        if (!abort.signal.aborted) {
          setSeats({ forumUserId, player: { name: 'Você' }, rivals: [] });
        }
      }
    };
    void load();
    return () => abort.abort();
  }, [forumUserId]);

  if (!seats || seats.forumUserId !== forumUserId) {
    return (
      <p className={handles.tavernEmbedWait} role="status">
        Puxando uma cadeira...
      </p>
    );
  }
  return <DiceGame player={seats.player} rivals={seats.rivals} />;
};

export default DiceTable;
