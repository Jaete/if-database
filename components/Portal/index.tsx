'use client';

import type { CSSProperties } from 'react';

import type { IPortalContent } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { usePortal } from './usePortal';
import { topicDetail } from '@/lib/portalView';
import { PORTAL_HOME_COUNTS as HOME } from '@/lib/portalLimits';

import Banner from './Banner';
import Card from './Card';
import CenterTitle from './CenterTitle';
import DetailDialog from './DetailDialog';
import Footer from './Footer';
import Header from './Header';
import ListRow from './ListRow';
import MapCard from './MapCard';
import SectionHeading from './SectionHeading';
import TopicRow from './TopicRow';
import PortalHandles from './handles';

import '@/styles/components/portal.scss';

interface IProps {
  content: IPortalContent;
  // Prefix for forum-relative links (socials, dialog actions).
  forumOrigin: string;
  // Strip shown above the page (draft preview).
  previewLabel?: string;
}

const Portal = ({ content, forumOrigin, previewLabel }: IProps) => {
  const handles = useCssHandles(PortalHandles);
  const { dialog, openDetail, openIndex, openSection, close } =
    usePortal(content);

  // Hero/map/footer art come from data, so they reach the SCSS as custom properties.
  const artVars = {
    '--portal-hero': `url(${JSON.stringify(content.hero.image)})`,
    '--portal-map': `url(${JSON.stringify(content.map.image)})`,
    '--portal-footer': `url(${JSON.stringify(content.footer.image)})`,
  } as CSSProperties;

  return (
    <div id="inicio" className={handles.portal} style={artVars}>
      {previewLabel && (
        <p role="status" className={handles.portalPreview}>
          {previewLabel}
        </p>
      )}
      <Header
        logo={content.logo}
        items={content.nav}
        forumOrigin={forumOrigin}
        onOpenSection={openSection}
        onSelect={openDetail}
      />
      <main>
        <Banner content={content} onSelect={openDetail} />
        <div className={`${handles.portalWrap} ${handles.portalContent}`}>
          <section id="mundo" aria-labelledby="mundo-titulo">
            <CenterTitle id="mundo-titulo" variant="world">
              {content.worldTitle}
            </CenterTitle>
            <div className={handles.portalRegions}>
              {content.regions.slice(0, HOME.regions).map((region) => (
                <Card
                  key={region.id}
                  variant="region"
                  title={region.title}
                  subtitle={region.subtitle}
                  image={region.image}
                  symbol={region.symbol}
                  tone={region.tone}
                  onSelect={() =>
                    openDetail({
                      label: content.labels.regions,
                      title: region.title,
                      copy: region.copy,
                    })
                  }
                />
              ))}
            </div>
          </section>
          <div className={handles.portalPair}>
            <section className={handles.portalSection} id="aventuras">
              <SectionHeading
                icon={content.headings.quests.icon}
                title={content.headings.quests.title}
                action={content.headings.quests.action}
                color="oxblood"
                onAction={() => openIndex('quests')}
              />
              <div className={handles.portalRows}>
                {content.quests.slice(0, HOME.quests).map((quest) => (
                  <ListRow
                    key={quest.id}
                    variant="quest"
                    title={quest.title}
                    summary={quest.preview}
                    thumb={quest.image}
                    status={quest.status}
                    onSelect={() =>
                      openDetail({
                        label: quest.status,
                        title: quest.title,
                        copy: quest.copy,
                      })
                    }
                  />
                ))}
              </div>
            </section>
            <section className={handles.portalSection} id="avisos">
              <SectionHeading
                icon={content.headings.news.icon}
                title={content.headings.news.title}
                action={content.headings.news.action}
                color="slate"
                onAction={() => openIndex('news')}
              />
              <div className={handles.portalRows}>
                {content.news.slice(0, HOME.news).map((item) => (
                  <ListRow
                    key={item.id}
                    variant="news"
                    title={item.title}
                    summary={item.copy}
                    thumb={item.image}
                    time={item.date}
                    onSelect={() =>
                      openDetail({
                        label: item.date,
                        title: item.title,
                        copy: item.copy,
                      })
                    }
                  />
                ))}
              </div>
            </section>
          </div>
          <div className={handles.portalPair}>
            <section className={handles.portalSection} id="personagens">
              <SectionHeading
                icon={content.headings.roster.icon}
                title={content.headings.roster.title}
                action={content.headings.roster.action}
                color="forest"
                onAction={() => openIndex('roster')}
              />
              <div className={handles.portalCards}>
                {content.characters
                  .slice(0, HOME.characters)
                  .map((character) => (
                    <Card
                      key={character.id}
                      variant="profile"
                      title={character.title}
                      subtitle={character.role}
                      image={character.image}
                      symbol={character.symbol}
                      tone={character.tone}
                      onSelect={() =>
                        openDetail({
                          label: content.labels.characters,
                          title: character.title,
                          copy: character.copy,
                        })
                      }
                    />
                  ))}
              </div>
            </section>
            <section className={handles.portalSection} id="eventos">
              <SectionHeading
                icon={content.headings.agenda.icon}
                title={content.headings.agenda.title}
                action={content.headings.agenda.action}
                color="slate"
                onAction={() => openIndex('agenda')}
              />
              <div className={handles.portalCards}>
                {content.events.slice(0, HOME.events).map((event) => (
                  <Card
                    key={event.id}
                    variant="event"
                    title={event.title}
                    subtitle={event.subtitle}
                    image={event.image}
                    date={{ day: event.day, month: event.month }}
                    onSelect={() =>
                      openDetail({
                        label: event.subtitle,
                        title: event.title,
                        copy: event.copy,
                      })
                    }
                  />
                ))}
              </div>
            </section>
          </div>
          <div className={`${handles.portalPair} ${handles.portalPair}--last`}>
            <section className={handles.portalSection} id="forum">
              <SectionHeading
                icon={content.headings.topics.icon}
                title={content.headings.topics.title}
                action={content.headings.topics.action}
                color="oxblood"
                onAction={() => openIndex('topics')}
              />
              <div className={handles.portalRows}>
                {content.topics.slice(0, HOME.topics).map((topic) => (
                  <TopicRow
                    key={topic.id}
                    topic={topic}
                    onSelect={() => openDetail(topicDetail(topic))}
                  />
                ))}
              </div>
            </section>
            <MapCard
              map={content.map}
              forumOrigin={forumOrigin}
              onSelect={openDetail}
            />
          </div>
        </div>
      </main>
      <Footer
        content={content}
        forumOrigin={forumOrigin}
        onSelect={openDetail}
      />
      <DetailDialog
        entry={dialog}
        forumOrigin={forumOrigin}
        onSelect={openDetail}
        onClose={close}
      />
    </div>
  );
};

export default Portal;
