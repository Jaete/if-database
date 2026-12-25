'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ITavernGame } from '@/lib/tavernGames';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useTavern } from '@/hooks/useTavern';
import MusicBox from '../MusicBox';
import TavernHubHandles from './handles';
import '@/styles/components/tavernHub.scss';

interface IProps {
  games: readonly ITavernGame[];
}

const TavernHub = ({ games }: IProps) => {
  const handles = useCssHandles(TavernHubHandles);
  const { base, embed } = useTavern();
  // The embed adds no history entries: they would be the forum page's too.
  const nav = { replace: embed, scroll: !embed };
  const unseated = games.filter((game) => !game.art);

  const renderPlaque = (game: ITavernGame) => (
    <span className={handles.tavernHubPlaque}>
      <strong className={handles.tavernHubName}>{game.name}</strong>
      <span className={handles.tavernHubDescription}>{game.description}</span>
    </span>
  );

  return (
    <section className={handles.tavernHub}>
      <MusicBox />
      <div className={handles.tavernHubScene}>
        <Image
          src="/taverna/hub/salao.webp"
          alt=""
          fill
          unoptimized
          loading="eager"
          fetchPriority="high"
          className={handles.tavernHubBackdrop}
        />
        <h1 className={handles.tavernHubTitle}>Taverna</h1>

        {games.map(
          (game) =>
            game.art && (
              <Link
                key={game.slug}
                href={`${base}/${game.slug}`}
                {...nav}
                className={`${handles.tavernHubTable} ${handles.tavernHubTable}--${game.art.seat}`}
              >
                <span className={handles.tavernHubShadow} />
                <Image
                  src={game.art.image}
                  alt=""
                  fill
                  unoptimized
                  loading="eager"
                  className={handles.tavernHubArt}
                />
                <span className={handles.tavernHubTarget} />
                {renderPlaque(game)}
              </Link>
            )
        )}

        {unseated.length > 0 && (
          <ul className={handles.tavernHubExtras}>
            {unseated.map((game) => (
              <li key={game.slug}>
                <Link href={`${base}/${game.slug}`} {...nav}>
                  {renderPlaque(game)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export default TavernHub;
