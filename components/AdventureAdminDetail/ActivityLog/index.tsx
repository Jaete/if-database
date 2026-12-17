'use client';

import {
  formatAdventureDateTime,
  type IAdventureAdminView,
} from '@/lib/adventureAdminClient';
import { useCssHandles } from '@/hooks/useCssHandles';
import { xpStateLabel } from '@/lib/adventureFormat';
import { ClockIcon } from '../../Icons';
import AdventureAdminDetailHandles from '../handles';
import { describeAdventureLog } from './describe';
import ActivityLogHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
}

/** Key dates (quiet) and the audit trail; the trail is hidden while empty. */
const ActivityLog = ({ view }: IProps) => {
  const handles = useCssHandles(ActivityLogHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const finished = view.status === 'finished';
  const pending = view.participants.filter(
    (p) => p.xpStatus === 'pending'
  ).length;

  return (
    <>
      <section
        className={`${page.adventureDetailPanel} ${handles.detailLogQuiet}`}
        aria-labelledby="adventure-detail-dates"
      >
        <h2 id="adventure-detail-dates" className={handles.detailLogTitle}>
          Datas
        </h2>
        {finished && (
          <p className={handles.detailLogSituation}>
            Finalizada
            {view.finishedBy &&
              ` por ${view.finishedBy.username ?? `#${view.finishedBy.forumUserId}`}`}
            .
            {pending > 0 && (
              <>
                {' '}
                <span className={handles.detailLogFlag}>
                  <ClockIcon />
                  {pending} {pending === 1 ? 'participante' : 'participantes'}{' '}
                  com {xpStateLabel('pending')}
                </span>
              </>
            )}
          </p>
        )}
        <dl className={handles.detailLogDates}>
          <dt>Criada</dt>
          <dd>{formatAdventureDateTime(view.createdAt)}</dd>
          <dt>Atualizada</dt>
          <dd>{formatAdventureDateTime(view.updatedAt)}</dd>
          {view.finishedAt && (
            <>
              <dt>Finalizada</dt>
              <dd>{formatAdventureDateTime(view.finishedAt)}</dd>
            </>
          )}
        </dl>
      </section>
      {view.logs.length > 0 && (
        <section
          className={page.adventureDetailPanel}
          aria-labelledby="adventure-detail-log"
        >
          <h2
            id="adventure-detail-log"
            className={page.adventureDetailPanelTitle}
          >
            Histórico
          </h2>
          <ol className={handles.detailLogList}>
            {view.logs.map((entry) => (
              <li key={entry.id} className={handles.detailLogItem}>
                <time className={handles.detailLogTime} dateTime={entry.at}>
                  {formatAdventureDateTime(entry.at)}
                </time>
                <span className={handles.detailLogText}>
                  <b>{entry.byUsername ?? 'Alguém'}</b>{' '}
                  {describeAdventureLog(entry)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
};

export default ActivityLog;
