'use client';

import Image from 'next/image';
import { useState, type CSSProperties, type FocusEvent } from 'react';

import type { IPortalSpotlightBlock } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import ChevronLeftIcon from '@/components/Icons/ChevronLeftIcon';
import ChevronRightIcon from '@/components/Icons/ChevronRightIcon';
import { PORTAL_SHORTCUTS, visibleShortcuts } from '@/lib/portalFeeds';
import { PORTAL_SCROLL_AFTER } from '@/lib/portalLimits';
import {
  plotParagraphs,
  resolvePortalHref,
  spotlightParts,
} from '@/lib/portalView';
import { useSpotlightCarousel } from './useSpotlightCarousel';
import { usePortalSession } from '../forumSession';

import PortalSpotlightHandles from './handles';

interface IProps {
  block: IPortalSpotlightBlock;
  forumOrigin: string;
}

const Spotlight = ({ block, forumOrigin }: IProps) => {
  const handles = useCssHandles(PortalSpotlightHandles);
  const [expanded, setExpanded] = useState(false);
  const { loggedIn, simple } = usePortalSession();
  const carousel = useSpotlightCarousel(block.items.length, simple);

  const parts = spotlightParts(block);
  const { plot, recent, ads } = block;
  const paragraphs = plotParagraphs(plot.text);
  const posts = recent.posts;
  const scrolls = (posts?.length ?? 0) > PORTAL_SCROLL_AFTER;
  const shortcuts = visibleShortcuts(recent.shortcuts ?? [], loggedIn).flatMap(
    (key) => {
      const link = resolvePortalHref(PORTAL_SHORTCUTS[key].href, forumOrigin);
      return link.kind === 'forum'
        ? [{ key, label: PORTAL_SHORTCUTS[key].label, link }]
        : [];
    }
  );

  const plotId = `${block.id}-trama`;
  const textId = `${block.id}-trama-texto`;
  const recentId = `${block.id}-mensagens`;
  const boardId = `${block.id}-cartazes`;
  const total = block.items.length;
  const slide = block.items[carousel.index];
  // Slots on the track: every position between where the last move started
  // and where it ended, plus one neighbour each side.
  const first = Math.min(carousel.pos, carousel.from) - 1;
  const last = Math.max(carousel.pos, carousel.from) + 1;
  const slots = Array.from(
    { length: total > 1 ? last - first + 1 : 1 },
    (_, k) => (total > 1 ? first + k : 0)
  );

  // Name of the whole block: the first part that is on.
  const nameProps = parts.plot
    ? { 'aria-labelledby': plotId }
    : { 'aria-labelledby': parts.recent ? recentId : boardId };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      carousel.setEngaged(false);
    }
  };

  const renderPoster = (item: (typeof block.items)[number]) => (
    <Image
      src={item.image}
      alt={item.alt}
      fill
      // The poster is at most 327px wide.
      sizes="(max-width: 327px) 100vw, 327px"
      loading="eager"
      draggable={false}
    />
  );

  return (
    <section id={block.id} className={handles.portalSpotFrame} {...nameProps}>
      <div
        className={`${handles.portalSpot}${
          parts.ads && !parts.recent ? ` ${handles.portalSpot}--boardAlone` : ''
        }`}
      >
        {parts.plot && (
          <article
            className={`${handles.portalSpotPlot}${
              expanded ? ` ${handles.portalSpotPlot}--open` : ''
            }`}
            style={
              plot.image && !simple
                ? ({
                    '--portal-spot-art': `url(${JSON.stringify(plot.image)})`,
                  } as CSSProperties)
                : undefined
            }
          >
            <span className={handles.portalSpotLabel}>{plot.label}</span>
            <h3 id={plotId} className={handles.portalSpotPlotTitle}>
              {plot.title}
            </h3>
            <div id={textId} className={handles.portalSpotPlotText}>
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
            {plot.tagline && (
              <p className={handles.portalSpotTagline}>{plot.tagline}</p>
            )}
            {paragraphs.length > 1 && (
              <button
                type="button"
                className={handles.portalSpotMore}
                aria-expanded={expanded}
                aria-controls={textId}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? 'Mostrar menos' : 'Ler a trama inteira'}
              </button>
            )}
          </article>
        )}

        {parts.recent && (
          <div className={handles.portalSpotRecent}>
            <h3 id={recentId} className={handles.portalSpotLabel}>
              {recent.label}
            </h3>
            {posts && posts.length > 0 ? (
              <div
                className={`${handles.portalSpotScroll}${
                  scrolls ? ` ${handles.portalSpotScroll}--on` : ''
                }`}
                // A scrolling list has to be reachable by keyboard.
                tabIndex={scrolls ? 0 : undefined}
                role={scrolls ? 'region' : undefined}
                aria-label={scrolls ? recent.label : undefined}
              >
                <ul className={handles.portalSpotList}>
                  {posts.map((post) => {
                    const link = resolvePortalHref(post.href, forumOrigin);
                    return (
                      <li key={post.id}>
                        {link.kind === 'forum' || link.kind === 'external' ? (
                          <a
                            className={handles.portalSpotPost}
                            href={link.href}
                            target={link.target}
                            rel={link.rel}
                          >
                            <span
                              className={handles.portalSpotPostSymbol}
                              aria-hidden="true"
                            >
                              ⚔
                            </span>
                            <strong className={handles.portalSpotPostTitle}>
                              {post.title}
                            </strong>
                            <small className={handles.portalSpotPostMeta}>
                              <em className={handles.portalSpotPostCategory}>
                                {post.category}
                              </em>
                              {` · aberto por ${post.author} · ${post.when}`}
                            </small>
                          </a>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p className={handles.portalSpotEmpty}>
                {posts
                  ? 'Nenhuma mensagem recente.'
                  : 'Não foi possível carregar as mensagens.'}
                {!posts && (
                  <>
                    {' '}
                    <a
                      href={`${forumOrigin}/forum`}
                      target="_top"
                      rel="noopener"
                    >
                      Ver no fórum
                    </a>
                  </>
                )}
              </p>
            )}
            {shortcuts.length > 0 && (
              <div className={handles.portalSpotShortcuts}>
                {shortcuts.map(({ key, label, link }) => (
                  <a
                    key={key}
                    className={handles.portalSpotShortcut}
                    href={link.href}
                    target={link.target}
                    rel={link.rel}
                  >
                    {label}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {parts.ads && slide && (
          <aside
            className={handles.portalSpotBoard}
            aria-roledescription="carrossel"
            aria-labelledby={boardId}
            onMouseEnter={() => carousel.setEngaged(true)}
            onMouseLeave={() => carousel.setEngaged(false)}
            onFocus={() => carousel.setEngaged(true)}
            onBlur={onBlur}
          >
            <h3 id={boardId} className={handles.portalSpotLabel}>
              {ads.label}
            </h3>
            <div className={handles.portalSpotSlide}>
              <div
                className={handles.portalSpotTrack}
                style={{ transform: `translateX(${-carousel.pos * 100}%)` }}
                aria-live={carousel.running ? 'off' : 'polite'}
              >
                {slots.map((position) => {
                  const at = carousel.mod(position);
                  const item = block.items[at];
                  const active = position === carousel.pos;
                  const link = resolvePortalHref(item.href, forumOrigin);
                  const label = `Cartaz ${at + 1} de ${total}`;
                  const poster = renderPoster(item);
                  return (
                    <div
                      key={position}
                      className={handles.portalSpotPane}
                      style={{ left: `${position * 100}%` }}
                      role="group"
                      aria-roledescription="slide"
                      aria-label={label}
                      // Off-screen slides are out of the tab order and hidden
                      // from screen readers.
                      inert={!active}
                    >
                      {link.kind === 'forum' ||
                      link.kind === 'external' ||
                      link.kind === 'anchor' ? (
                        <a
                          href={link.href}
                          {...(link.kind !== 'anchor' && {
                            target: link.target,
                            rel: link.rel,
                          })}
                          // An image without alt text still needs a name.
                          aria-label={item.alt ? undefined : label}
                          className={handles.portalSpotPoster}
                        >
                          {poster}
                        </a>
                      ) : (
                        <div className={handles.portalSpotPoster}>{poster}</div>
                      )}
                    </div>
                  );
                })}
              </div>
              {block.items.length > 1 && (
                <div className={handles.portalSpotControls}>
                  <button
                    type="button"
                    className={handles.portalSpotButton}
                    aria-label="Cartaz anterior"
                    onClick={carousel.prev}
                  >
                    <ChevronLeftIcon />
                  </button>
                  <div className={handles.portalSpotDots}>
                    {block.items.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`${handles.portalSpotDot}${
                          index === carousel.index
                            ? ` ${handles.portalSpotDot}--on`
                            : ''
                        }`}
                        aria-label={`Ir ao cartaz ${index + 1} de ${block.items.length}`}
                        aria-current={
                          index === carousel.index ? 'true' : undefined
                        }
                        onClick={() => carousel.goTo(index)}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className={handles.portalSpotButton}
                    aria-label="Próximo cartaz"
                    onClick={carousel.next}
                  >
                    <ChevronRightIcon />
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
};

export default Spotlight;
