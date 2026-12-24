'use client';

import type { TCardArtMap } from '@/lib/cardArt';
import type { ICreatureStats } from '@/lib/cardGame/stats';
import type { ICardDef } from '@/lib/cardGame/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import GameCard from '../../GameCard';
import CardPeekHandles from './handles';

interface IProps {
  card: ICardDef;
  artMap: TCardArtMap;
  stats?: ICreatureStats;
  note?: string;
}

/** The hovered table card, read at full size over the journal. */
const CardPeek = ({ card, artMap, stats, note }: IProps) => {
  const handles = useCssHandles(CardPeekHandles);

  return (
    <div className={handles.cardGamePeek} aria-hidden="true">
      <GameCard card={card} artMap={artMap} stats={stats} />
      {note && <p className={handles.cardGamePeekNote}>{note}</p>}
    </div>
  );
};

export default CardPeek;
