'use client';

import Link from 'next/link';
import type { ITavernGame } from '@/lib/tavernGames';
import { useCssHandles } from '@/hooks/useCssHandles';
import TavernHubHandles from './handles';
import '@/styles/components/tavernHub.scss';

interface IProps {
  games: readonly ITavernGame[];
}

const TavernHub = ({ games }: IProps) => {
  const handles = useCssHandles(TavernHubHandles);

  return (
    <section className={handles.tavernHub}>
      <h1 className={handles.tavernHubTitle}>Taverna</h1>
      <p className={handles.tavernHubLead}>
        Puxe uma cadeira e escolha a mesa.
      </p>
      <ul className={handles.tavernHubList}>
        {games.map((game) => (
          <li key={game.slug}>
            <Link
              href={`/taverna/${game.slug}`}
              className={handles.tavernHubGame}
            >
              <span className={handles.tavernHubName}>{game.name}</span>
              <span className={handles.tavernHubDescription}>
                {game.description}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default TavernHub;
