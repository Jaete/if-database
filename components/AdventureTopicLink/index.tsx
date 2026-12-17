'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ExternalLinkIcon } from '../Icons';
import AdventureTopicLinkHandles from './handles';
import '@/styles/components/adventureTopicLink.scss';

interface IProps {
  forumTopicId: number;
  /** `topicUrl` as the API returns it. */
  href: string;
}

/** `#id` of the forum topic, opening it in a new tab. */
const AdventureTopicLink = ({ forumTopicId, href }: IProps) => {
  const handles = useCssHandles(AdventureTopicLinkHandles);
  return (
    <a
      className={handles.adventureTopicLink}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="Abrir o tópico no fórum"
    >
      #{forumTopicId}
      <ExternalLinkIcon aria-hidden="true" />
      <span className={handles.adventureTopicLinkHint}>
        {' '}
        (abre o fórum em nova aba)
      </span>
    </a>
  );
};

export default AdventureTopicLink;
