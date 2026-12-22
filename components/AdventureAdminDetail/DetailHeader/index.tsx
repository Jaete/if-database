'use client';

import {
  adventureLabel,
  formatAdventureDate,
  type IAdventureAdminView,
} from '@/lib/adventureAdminClient';
import { payoutState } from '@/lib/adventureFormat';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ExternalLinkIcon } from '../../Icons';
import AdventureStatus from '../../AdventureStatus';
import AdventureTopicLink from '../../AdventureTopicLink';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import DetailHeaderHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
}

const plural = (n: number) => `${n} ${n === 1 ? 'personagem' : 'personagens'}`;

/** Title, topic, situation and key facts of the adventure. */
const DetailHeader = ({ view }: IProps) => {
  const handles = useCssHandles(DetailHeaderHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  // XP, items and gil: a participant counts while any delivery is open.
  const pending = view.participants.filter(
    (p) => payoutState(p) === 'pending'
  ).length;
  const failed = view.participants.filter(
    (p) => payoutState(p) === 'failed'
  ).length;

  return (
    <header className={handles.detailHeader}>
      <div className={handles.detailHeaderMain}>
        <div className={handles.detailHeaderMeta}>
          <AdventureTopicLink
            forumTopicId={view.forumTopicId}
            href={view.topicUrl}
          />
          <AdventureStatus
            status={view.status}
            xpPending={pending}
            xpFailed={failed}
            noGroup={view.status === 'active' && view.participants.length === 0}
            layout="inline"
          />
        </div>
        <h1
          title={adventureLabel(view)}
          className={`${handles.detailHeaderTitle}${
            view.topicTitle
              ? ''
              : ` ${applyModifiers(handles.detailHeaderTitle, 'untitled')}`
          }`}
        >
          {adventureLabel(view)}
        </h1>
        <p className={handles.detailHeaderLead}>
          Narrador <b>{view.narrator.username}</b> ·{' '}
          {plural(view.participants.length)} · iniciada em{' '}
          {formatAdventureDate(view.createdAt)}
          {view.finishedAt &&
            ` · finalizada em ${formatAdventureDate(view.finishedAt)}`}
        </p>
      </div>
      <a
        className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
        href={view.topicUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLinkIcon />
        Abrir o tópico
      </a>
    </header>
  );
};

export default DetailHeader;
