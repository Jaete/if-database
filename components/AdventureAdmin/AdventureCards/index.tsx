'use client';

import Link from 'next/link';
import {
  adventureHref,
  adventureLabel,
  formatAdventureDate,
  type IAdventureSummary,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import AdventureStatus from '../../AdventureStatus';
import AdventureTopicLink from '../../AdventureTopicLink';
import Skeleton from '../../Skeleton';
import AdventureAdminHandles from '../handles';
import AdventureCardsHandles from './handles';

interface IProps {
  /** Cards to show, or null for the loading skeleton. */
  items: IAdventureSummary[] | null;
}

const GHOST_CARDS = [0, 1, 2];

/** The list on small screens: the table's columns become one card per adventure. */
const AdventureCards = ({ items }: IProps) => {
  const handles = useCssHandles(AdventureCardsHandles);
  const shared = useCssHandles(AdventureAdminHandles);

  return (
    <ul className={handles.adventureCards} aria-busy={items === null}>
      {items === null &&
        GHOST_CARDS.map((card) => (
          <li key={card} className={handles.adventureAdminCard}>
            <span className={shared.adventureAdminTitleLink}>
              <Skeleton>Nome de uma aventura</Skeleton>
            </span>
            <Skeleton>Em andamento</Skeleton>
            <Skeleton>#0000 narrador Nome 0 personagens</Skeleton>
          </li>
        ))}
      {items?.map((adventure) => {
        const count = adventure.participantCount;
        return (
          <li
            key={adventure.forumTopicId}
            className={handles.adventureAdminCard}
          >
            <Link
              href={adventureHref(adventure.forumTopicId)}
              prefetch={false}
              className={`${shared.adventureAdminTitleLink}${
                adventure.topicTitle
                  ? ''
                  : ` ${applyModifiers(shared.adventureAdminTitleLink, 'untitled')}`
              }`}
            >
              {adventureLabel(adventure)}
            </Link>
            <AdventureStatus
              status={adventure.status}
              xpPending={adventure.xp.pending}
              xpFailed={adventure.xp.failed}
              noGroup={
                adventure.status === 'active' &&
                adventure.participantCount === 0
              }
              layout="inline"
            />
            <div className={handles.adventureAdminCardMeta}>
              <AdventureTopicLink
                forumTopicId={adventure.forumTopicId}
                href={adventure.topicUrl}
              />
              <span>
                narrador{' '}
                <b className={handles.adventureAdminCardNarrator}>
                  {adventure.narrator.username}
                </b>
              </span>
              <span>
                {count} {count === 1 ? 'personagem' : 'personagens'}
              </span>
              <span className={handles.adventureAdminCardDates}>
                {formatAdventureDate(adventure.createdAt)}
                {adventure.finishedAt &&
                  ` → ${formatAdventureDate(adventure.finishedAt)}`}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

export default AdventureCards;
