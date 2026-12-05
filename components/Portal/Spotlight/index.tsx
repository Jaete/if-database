'use client';

import Image from 'next/image';
import { useState, type CSSProperties, type FocusEvent } from 'react';

import type { IPortalSpotlightBlock } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { PORTAL_SHORTCUTS } from '@/lib/portalFeeds';
import { PORTAL_SCROLL_AFTER } from '@/lib/portalLimits';
import {
  plotParagraphs,
  resolvePortalHref,
  spotlightParts,
} from '@/lib/portalView';
import { useSpotlightCarousel } from './useSpotlightCarousel';

import PortalSpotlightHandles from './handles';

interface IProps {
  block: IPortalSpotlightBlock;
  forumOrigin: string;
}

const Spotlight = ({ block, forumOrigin }: IProps) => {
  const handles = useCssHandles(PortalSpotlightHandles);
  const [expanded, setExpanded] = useState(false);
  const carousel = useSpotlightCarousel(block.items.length, block.ads.autoplay);

  const parts = spotlightParts(block);
  const { plot, recent, ads } = block;
  const paragraphs = plotParagraphs(plot.text);
  const posts = recent.posts;
  const scrolls = (posts?.length ?? 0) > PORTAL_SCROLL_AFTER;
  const shortcuts = (recent.shortcuts ?? []).flatMap((key) => {
    const link = resolvePortalHref(PORTAL_SHORTCUTS[key].href, forumOrigin);
    return link.kind === 'forum'
      ? [{ key, label: PORTAL_SHORTCUTS[key].label, link }]
      : [];
  });

  const plotId = `${block.id}-trama`;
  const textId = `${block.id}-trama-texto`;
  const recentId = `${block.id}-mensagens`;
  const adsId = `${block.id}-anuncios`;
  const slide = block.items[carousel.index];
  const slideLink = slide ? resolvePortalHref(slide.href, forumOrigin) : null;
  const slideLabel = `Anúncio ${carousel.index + 1} de ${block.items.length}`;

  // Name of the whole block: the first part that is on.
  const nameProps = parts.plot
    ? { 'aria-labelledby': plotId }
    : { 'aria-labelledby': parts.recent ? recentId : adsId };

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      carousel.setEngaged(false);
    }
  };

  const poster = slide && (
    <Image
      src={slide.image}
      alt={slide.alt}
      fill
      // Widest the poster gets: 330px in the one-column phone layout (under
      // 480px of viewport), 262px in every other layout (ads-only band).
      sizes="(max-width: 479px) 330px, 262px"
      draggable={false}
    />
  );

  return (
    <section id={block.id} className={handles.portalSpotFrame} {...nameProps}>
      <div
        className={`${handles.portalSpot}${
          parts.ads && !parts.recent ? ` ${handles.portalSpot}--adsAlone` : ''
        }`}
      >
        {parts.plot && (
          <article
            className={`${handles.portalSpotPlot}${
              expanded ? ` ${handles.portalSpotPlot}--open` : ''
            }`}
            style={
              plot.image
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
                    <a href={forumOrigin || '/'} target="_top" rel="noopener">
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
            className={handles.portalSpotAds}
            aria-roledescription="carrossel"
            aria-labelledby={adsId}
            onMouseEnter={() => carousel.setEngaged(true)}
            onMouseLeave={() => carousel.setEngaged(false)}
            onFocus={() => carousel.setEngaged(true)}
            onBlur={onBlur}
          >
            <h3 id={adsId} className={handles.portalSpotLabel}>
              {ads.label}
            </h3>
            <div
              className={handles.portalSpotSlide}
              role="group"
              aria-roledescription="slide"
              aria-label={slideLabel}
              aria-live={carousel.running ? 'off' : 'polite'}
            >
              {slideLink &&
              (slideLink.kind === 'forum' ||
                slideLink.kind === 'external' ||
                slideLink.kind === 'anchor') ? (
                <a
                  href={slideLink.href}
                  {...(slideLink.kind !== 'anchor' && {
                    target: slideLink.target,
                    rel: slideLink.rel,
                  })}
                  // An image without alt text still needs a name as a link.
                  aria-label={slide.alt ? undefined : slideLabel}
                  className={handles.portalSpotPoster}
                >
                  {poster}
                </a>
              ) : (
                <div className={handles.portalSpotPoster}>{poster}</div>
              )}
            </div>
            {block.items.length > 1 && (
              <div className={handles.portalSpotControls}>
                <button
                  type="button"
                  className={handles.portalSpotButton}
                  aria-label="Anúncio anterior"
                  onClick={carousel.prev}
                >
                  ‹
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
                      aria-label={`Ir ao anúncio ${index + 1} de ${block.items.length}`}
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
                  aria-label="Próximo anúncio"
                  onClick={carousel.next}
                >
                  ›
                </button>
                {carousel.rotates && (
                  <button
                    type="button"
                    className={handles.portalSpotButton}
                    aria-label={
                      carousel.paused
                        ? 'Retomar troca automática'
                        : 'Pausar troca automática'
                    }
                    aria-pressed={carousel.paused}
                    onClick={carousel.toggleStopped}
                  >
                    {carousel.paused ? '▶' : '❚❚'}
                  </button>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
    </section>
  );
};

export default Spotlight;
