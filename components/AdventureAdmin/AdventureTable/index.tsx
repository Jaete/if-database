'use client';

import Link from 'next/link';
import {
  adventureHref,
  adventureLabel,
  formatAdventureDate,
  type IAdventureSummary,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import AdventurePortrait from '../../AdventurePortrait';
import AdventureStatus from '../../AdventureStatus';
import AdventureTopicLink from '../../AdventureTopicLink';
import NarratorAvatar from '../../NarratorAvatar';
import Skeleton from '../../Skeleton';
import AdventureAdminHandles from '../handles';
import AdventureTableHandles from './handles';

interface IProps {
  /** Rows to show, or null for the loading skeleton. */
  items: IAdventureSummary[] | null;
}

const COLUMNS = [
  'Tópico',
  'Narrador',
  'Situação',
  'Grupo',
  'Início',
  'Finalização',
];
const GHOST_ROWS = [0, 1, 2, 3, 4];

const AdventureTable = ({ items }: IProps) => {
  const handles = useCssHandles(AdventureTableHandles);
  const shared = useCssHandles(AdventureAdminHandles);

  return (
    <div className={handles.adventureTableScroll}>
      <table className={handles.adventureTable} aria-busy={items === null}>
        <thead>
          <tr>
            {COLUMNS.map((name) => (
              <th key={name} scope="col" className={handles.adventureTableHead}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items === null &&
            GHOST_ROWS.map((row) => (
              <tr key={row} className={handles.adventureTableRow}>
                <td className={handles.adventureTableCell}>
                  <span className={handles.adventureTableTitle}>
                    <Skeleton>Nome de uma aventura</Skeleton>
                  </span>
                  <Skeleton>#0000</Skeleton>
                </td>
                <td className={handles.adventureTableCell}>
                  <Skeleton>Narrador</Skeleton>
                </td>
                <td className={handles.adventureTableCell}>
                  <Skeleton>Em andamento</Skeleton>
                </td>
                <td className={handles.adventureTableCell}>
                  <Skeleton>000 000</Skeleton>
                </td>
                <td className={handles.adventureTableCell}>
                  <Skeleton>00/00/0000</Skeleton>
                </td>
                <td className={handles.adventureTableCell}>
                  <Skeleton>00/00/0000</Skeleton>
                </td>
              </tr>
            ))}
          {items?.map((adventure) => {
            const untitled = !adventure.topicTitle;
            return (
              <tr
                key={adventure.forumTopicId}
                className={handles.adventureTableRow}
              >
                <td className={handles.adventureTableCell}>
                  <Link
                    href={adventureHref(adventure.forumTopicId)}
                    prefetch={false}
                    className={`${shared.adventureAdminTitleLink} ${handles.adventureTableTitle}${
                      untitled
                        ? ` ${applyModifiers(shared.adventureAdminTitleLink, 'untitled')}`
                        : ''
                    }`}
                  >
                    {adventureLabel(adventure)}
                  </Link>
                  <AdventureTopicLink
                    forumTopicId={adventure.forumTopicId}
                    href={adventure.topicUrl}
                  />
                </td>
                <td className={handles.adventureTableCell}>
                  <span className={handles.adventureTableNarrator}>
                    <NarratorAvatar
                      name={adventure.narrator.username}
                      size="sm"
                    />
                    {adventure.narrator.username}
                  </span>
                </td>
                <td className={handles.adventureTableCell}>
                  <AdventureStatus
                    status={adventure.status}
                    xpPending={adventure.xp.pending}
                    xpFailed={adventure.xp.failed}
                    noGroup={
                      adventure.status === 'active' &&
                      adventure.participantCount === 0
                    }
                  />
                </td>
                <td className={handles.adventureTableCell}>
                  {adventure.participantCount === 0 ? (
                    <span className={handles.adventureTableNobody}>
                      ninguém ainda
                    </span>
                  ) : (
                    <span className={handles.adventureTableGroup}>
                      <span className={handles.adventureTableStack}>
                        {adventure.portraits.map((portrait) => (
                          <AdventurePortrait
                            key={portrait.playerId}
                            name={portrait.name}
                            image={portrait.image}
                            size="sm"
                            labeled
                          />
                        ))}
                      </span>
                      <b className={handles.adventureTableCount}>
                        {adventure.participantCount}
                        <span className={shared.adventureAdminSrOnly}>
                          {adventure.participantCount === 1
                            ? ' personagem'
                            : ' personagens'}
                        </span>
                      </b>
                    </span>
                  )}
                </td>
                <td className={handles.adventureTableCell}>
                  <span className={handles.adventureTableDate}>
                    {formatAdventureDate(adventure.createdAt)}
                  </span>
                </td>
                <td className={handles.adventureTableCell}>
                  {adventure.finishedAt ? (
                    <span className={handles.adventureTableDate}>
                      {formatAdventureDate(adventure.finishedAt)}
                    </span>
                  ) : (
                    <span
                      className={`${handles.adventureTableDate} ${applyModifiers(handles.adventureTableDate, 'none')}`}
                    >
                      —
                      <span className={shared.adventureAdminSrOnly}>
                        não finalizada
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default AdventureTable;
