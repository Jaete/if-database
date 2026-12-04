'use client';

import type { IPortalTopic } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';

import Avatar from '../Avatar';
import PortalTopicRowHandles from './handles';

interface IProps {
  topic: IPortalTopic;
  onSelect: () => void;
}

const TopicRow = ({ topic, onSelect }: IProps) => {
  const handles = useCssHandles(PortalTopicRowHandles);

  return (
    <button type="button" className={handles.portalTopic} onClick={onSelect}>
      <span className={handles.portalTopicSymbol} aria-hidden="true">
        {topic.icon}
      </span>
      <span className={handles.portalTopicMain}>
        <strong className={handles.portalTopicTitle}>{topic.title}</strong>
        <span className={handles.portalTopicSub}>
          <span className={handles.portalTopicTag}>{topic.label}</span>
          {` · por ${topic.author}`}
        </span>
      </span>
      <span className={handles.portalTopicStats}>
        <span className={handles.portalTopicStat}>
          <b className={handles.portalTopicStatValue}>{topic.replies}</b>
          <span className={handles.portalTopicStatLabel}>Respostas</span>
        </span>
        <span className={handles.portalTopicStat}>
          <b className={handles.portalTopicStatValue}>{topic.views}</b>
          <span className={handles.portalTopicStatLabel}>Visualizações</span>
        </span>
      </span>
      <span
        className={handles.portalTopicLast}
        aria-label={`Última resposta de ${topic.lastPoster}, ${topic.lastWhen}`}
      >
        <Avatar name={topic.lastPoster} />
        <span className={handles.portalTopicLastText}>
          <strong className={handles.portalTopicLastName}>
            {topic.lastPoster}
          </strong>
          <span className={handles.portalTopicLastWhen}>{topic.lastWhen}</span>
        </span>
      </span>
    </button>
  );
};

export default TopicRow;
