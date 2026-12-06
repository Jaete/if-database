'use client';

import type { IPortalBlock, IPortalDetail } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_SHORTCUTS, visibleShortcuts } from '@/lib/portalFeeds';
import {
  topicRowLink,
  homeItems,
  scrollsOnHome,
  topicDetail,
  resolvePortalHref,
  type PortalHeadedBlock,
} from '@/lib/portalView';

import { usePortalSession } from '../forumSession';

import Card from '../Card';
import CenterTitle from '../CenterTitle';
import ListRow from '../ListRow';
import MapCard from '../MapCard';
import OnlineBlock from '../OnlineBlock';
import SectionHeading from '../SectionHeading';
import Spotlight from '../Spotlight';
import TopicRow from '../TopicRow';
import PortalBlockHandles from './handles';

interface IProps {
  block: IPortalBlock;
  // True when the block shares its row with another one (half width).
  paired: boolean;
  forumOrigin: string;
  onSelect: (detail: IPortalDetail) => void;
  onOpenIndex: (block: PortalHeadedBlock) => void;
}

// Wax seals of the Guide steps when the Guide is not in the banner.
const SEALS = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;

// Heading strip colour is fixed per block type.
const HEADING_COLOR = {
  quests: 'oxblood',
  topics: 'oxblood',
  news: 'slate',
  events: 'slate',
  characters: 'forest',
} as const;

const Block = ({
  block,
  paired,
  forumOrigin,
  onSelect,
  onOpenIndex,
}: IProps) => {
  const handles = useCssHandles(PortalBlockHandles);
  const { loggedIn } = usePortalSession();
  const titleId = `${block.id}-titulo`;

  if (block.type === 'spotlight') {
    return <Spotlight block={block} forumOrigin={forumOrigin} />;
  }

  if (block.type === 'online') {
    return <OnlineBlock block={block} forumOrigin={forumOrigin} />;
  }

  if (block.type === 'map') {
    return (
      <MapCard block={block} forumOrigin={forumOrigin} onSelect={onSelect} />
    );
  }

  if (block.type === 'steps' || block.type === 'regions') {
    const isSteps = block.type === 'steps';
    // Half width: a bare strip on the left replaces the centred title.
    const title = paired ? (
      <SectionHeading id={titleId} title={block.title} color="forest" />
    ) : (
      <CenterTitle id={titleId} variant="world">
        {block.title}
      </CenterTitle>
    );
    return (
      <section
        id={block.id}
        className={`${handles.portalBlock}${isSteps ? ` ${handles.portalGuide}` : ''}`}
        aria-labelledby={titleId}
      >
        {title}
        <div className={isSteps ? handles.portalCards : handles.portalRegions}>
          {block.type === 'steps'
            ? homeItems(block).map((step, index) => (
                <Card
                  key={step.id}
                  variant="step"
                  title={step.title}
                  subtitle={step.subtitle}
                  image={step.image}
                  symbol={step.symbol}
                  focusY={step.focusY}
                  seal={SEALS[index]}
                  onSelect={() =>
                    onSelect({
                      label: block.label,
                      title: step.title,
                      copy: step.copy,
                      action: step.action,
                    })
                  }
                />
              ))
            : homeItems(block).map((region) => (
                <Card
                  key={region.id}
                  variant="region"
                  title={region.title}
                  subtitle={region.subtitle}
                  image={region.image}
                  symbol={region.symbol}
                  tone={region.tone}
                  onSelect={() =>
                    onSelect({
                      label: block.label,
                      title: region.title,
                      copy: region.copy,
                    })
                  }
                />
              ))}
        </div>
      </section>
    );
  }

  const { heading } = block;
  const isCards = block.type === 'characters' || block.type === 'events';
  return (
    <section
      className={handles.portalBlock}
      id={block.id}
      aria-labelledby={titleId}
    >
      <SectionHeading
        id={titleId}
        icon={heading.icon}
        title={heading.title}
        action={heading.action}
        color={HEADING_COLOR[block.type]}
        onAction={() => onOpenIndex(block)}
      />
      <div
        className={
          isCards
            ? handles.portalCards
            : `${handles.portalRows}${
                scrollsOnHome(block) ? ` ${handles.portalRowsScroll}` : ''
              }`
        }
        // A scrolling list has to be reachable by keyboard.
        tabIndex={!isCards && scrollsOnHome(block) ? 0 : undefined}
        role={!isCards && scrollsOnHome(block) ? 'region' : undefined}
        aria-label={
          !isCards && scrollsOnHome(block) ? heading.title : undefined
        }
      >
        {block.type === 'quests' &&
          homeItems(block).map((quest) => (
            <ListRow
              key={quest.id}
              variant="quest"
              title={quest.title}
              summary={quest.preview}
              thumb={quest.image}
              symbol={quest.symbol}
              status={quest.status}
              link={topicRowLink(quest.href, forumOrigin)}
              onSelect={() =>
                onSelect({
                  label: quest.status,
                  title: quest.title,
                  copy: quest.copy,
                })
              }
            />
          ))}
        {block.type === 'news' &&
          homeItems(block).map((item) => (
            <ListRow
              key={item.id}
              variant="news"
              title={item.title}
              summary={item.copy}
              thumb={item.image}
              symbol={heading.icon}
              time={item.date}
              link={topicRowLink(item.href, forumOrigin)}
              onSelect={() =>
                onSelect({
                  label: item.date,
                  title: item.title,
                  copy: item.copy,
                })
              }
            />
          ))}
        {block.type === 'characters' &&
          homeItems(block).map((character) => (
            <Card
              key={character.id}
              variant="profile"
              title={character.title}
              subtitle={character.role}
              image={character.image}
              symbol={character.symbol}
              tone={character.tone}
              onSelect={() =>
                onSelect({
                  label: block.label,
                  title: character.title,
                  copy: character.copy,
                })
              }
            />
          ))}
        {block.type === 'events' &&
          homeItems(block).map((event) => (
            <Card
              key={event.id}
              variant="event"
              title={event.title}
              subtitle={event.subtitle}
              image={event.image}
              date={{ day: event.day, month: event.month }}
              onSelect={() =>
                onSelect({
                  label: event.subtitle,
                  title: event.title,
                  copy: event.copy,
                })
              }
            />
          ))}
        {block.type === 'topics' &&
          homeItems(block).map((topic) => (
            <TopicRow
              key={topic.id}
              topic={topic}
              onSelect={() => onSelect(topicDetail(topic))}
            />
          ))}
      </div>
      {block.type === 'quests' &&
        visibleShortcuts(block.shortcuts ?? [], loggedIn).length > 0 && (
          <div className={handles.portalShortcuts}>
            {visibleShortcuts(block.shortcuts ?? [], loggedIn).map((key) => {
              const link = resolvePortalHref(
                PORTAL_SHORTCUTS[key].href,
                forumOrigin
              );
              return link.kind === 'forum' ? (
                <a
                  key={key}
                  className={handles.portalShortcut}
                  href={link.href}
                  target={link.target}
                  rel={link.rel}
                >
                  {PORTAL_SHORTCUTS[key].label}
                </a>
              ) : null;
            })}
          </div>
        )}
    </section>
  );
};

export default Block;
