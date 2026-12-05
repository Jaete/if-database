'use client';

import { useState } from 'react';

import type { IPortalOnlineBlock } from '@/db/portal/portal';
import type { IForumOnlineUser } from '@/lib/forumOnline';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  formatCount,
  onlineMembersText,
  onlineUsersWord,
  onlineView,
  resolvePortalHref,
} from '@/lib/portalView';
import { PORTAL_ONLINE_SCROLL_AFTER } from '@/lib/portalLimits';

import SectionHeading from '../SectionHeading';
import PortalOnlineHandles from './handles';

interface IProps {
  block: IPortalOnlineBlock;
  forumOrigin: string;
}

const OnlineBlock = ({ block, forumOrigin }: IProps) => {
  const handles = useCssHandles(PortalOnlineHandles);
  const [open, setOpen] = useState(false);

  const view = onlineView(block);
  const titleId = `${block.id}-titulo`;
  const dayId = `${block.id}-24h`;
  const { heading } = block;

  const profileLink = (user: IForumOnlineUser) => {
    const link = resolvePortalHref(`/u${user.userId}`, forumOrigin);
    return link.kind === 'forum' ? link : null;
  };

  if (!view) {
    const forum = resolvePortalHref('/forum', forumOrigin);
    return (
      <section
        id={block.id}
        className={handles.portalOnline}
        aria-labelledby={titleId}
      >
        <SectionHeading
          id={titleId}
          icon={heading.icon}
          title={heading.title}
          color="forest"
        />
        <div className={`${handles.portalOnlineCard}`}>
          <div className={handles.portalOnlineEmpty}>
            <p className={handles.portalOnlineEmptyTitle}>
              Não foi possível consultar o fórum agora
            </p>
            <p className={handles.portalOnlineEmptyText}>
              A lista de quem está conectado aparece no próprio fórum.
            </p>
            {forum.kind === 'forum' && (
              <a
                className={handles.portalOnlineButton}
                href={forum.href}
                target={forum.target}
                rel={forum.rel}
              >
                Ver no fórum
                <span aria-hidden="true">→</span>
              </a>
            )}
          </div>
        </div>
      </section>
    );
  }

  const { record, totals, last24h } = view;
  const scrolls = last24h.length > PORTAL_ONLINE_SCROLL_AFTER;
  const dayLabel = 'Conectados nas últimas 24 horas';

  return (
    <section
      id={block.id}
      className={handles.portalOnline}
      aria-labelledby={titleId}
    >
      <SectionHeading
        id={titleId}
        icon={heading.icon}
        title={heading.title}
        color="forest"
        meta={
          view.updated ? (
            <>
              atualizado às{' '}
              <time dateTime={view.updated.dateTime}>{view.updated.text}</time>
            </>
          ) : undefined
        }
      />
      <div className={handles.portalOnlineCard}>
        <div className={handles.portalOnlineMain}>
          <div className={handles.portalOnlineTop}>
            <p className={handles.portalOnlineLabel}>Online agora</p>
            <p className={handles.portalOnlineLead}>
              <span>
                Há{' '}
                <strong className={handles.portalOnlineTotal}>
                  {view.totalText}
                </strong>{' '}
                {onlineUsersWord(view.total)} online
              </span>
              <span className={handles.portalOnlineCounts}>{view.counts}</span>
            </p>
            {view.showNow && (
              <>
                <span className={handles.portalOnlineRule} aria-hidden="true" />
                {view.onlyGuests ? (
                  <p className={handles.portalOnlineGuests}>
                    Nenhum membro conectado agora, só visitantes.
                  </p>
                ) : (
                  view.names.length > 0 && (
                    <ul
                      className={handles.portalOnlineNames}
                      aria-label="Membros online agora"
                    >
                      {view.names.map((user) => {
                        const link = profileLink(user);
                        return (
                          <li key={user.userId}>
                            {link ? (
                              <a
                                className={handles.portalOnlineChip}
                                href={link.href}
                                target={link.target}
                                rel={link.rel}
                              >
                                {user.name}
                              </a>
                            ) : (
                              <span className={handles.portalOnlineChip}>
                                {user.name}
                              </span>
                            )}
                          </li>
                        );
                      })}
                      {view.more > 0 && (
                        <li className={handles.portalOnlineMore}>
                          e mais {formatCount(view.more)}
                        </li>
                      )}
                    </ul>
                  )
                )}
              </>
            )}
          </div>

          {last24h.length > 0 && (
            <div className={handles.portalOnlineDay}>
              <h3>
                <button
                  type="button"
                  className={handles.portalOnlineToggle}
                  aria-expanded={open}
                  aria-controls={dayId}
                  onClick={() => setOpen((value) => !value)}
                >
                  <span className={handles.portalOnlineToggleTitle}>
                    {dayLabel}
                  </span>
                  <span className={handles.portalOnlineToggleCount}>
                    {onlineMembersText(last24h.length)}
                  </span>
                  <svg
                    className={`${handles.portalOnlineChevron}${
                      open ? ` ${handles.portalOnlineChevron}--open` : ''
                    }`}
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 6l4 4 4-4" />
                  </svg>
                </button>
              </h3>
              <div
                id={dayId}
                className={`${handles.portalOnlinePanel}${
                  scrolls ? ` ${handles.portalOnlinePanel}--scroll` : ''
                }`}
                hidden={!open}
                // A scrolling list has to be reachable by keyboard.
                tabIndex={scrolls ? 0 : undefined}
                role={scrolls ? 'region' : undefined}
                aria-label={scrolls ? dayLabel : undefined}
              >
                <ul className={handles.portalOnlineList}>
                  {last24h.map((user, index) => {
                    const link = profileLink(user);
                    const sep = index < last24h.length - 1 ? ', ' : '';
                    return (
                      <li key={user.userId}>
                        {link ? (
                          <a
                            className={handles.portalOnlineName}
                            href={link.href}
                            target={link.target}
                            rel={link.rel}
                          >
                            {user.name}
                          </a>
                        ) : (
                          user.name
                        )}
                        {sep}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </div>

        {view.hasAside && (
          <div className={handles.portalOnlineAside}>
            {record && (
              <div className={handles.portalOnlineRecord}>
                <h3 className={handles.portalOnlineLabel}>Recorde</h3>
                <p className={handles.portalOnlineRecordRow}>
                  <span className={handles.portalOnlineRecordNumber}>
                    {formatCount(record.count)}
                  </span>
                  <span className={handles.portalOnlineRecordText}>
                    {onlineUsersWord(record.count)} ao mesmo tempo
                  </span>
                </p>
                {record.when && (
                  <p className={handles.portalOnlineRecordWhen}>
                    em {record.when}
                  </p>
                )}
              </div>
            )}
            {totals && (
              <div className={handles.portalOnlineTotals}>
                <h3 className={handles.portalOnlineLabel}>No fórum</h3>
                <dl className={handles.portalOnlineStats}>
                  {totals.members !== null && (
                    <>
                      <dt>Membros</dt>
                      <dd>{formatCount(totals.members)}</dd>
                    </>
                  )}
                  {totals.posts !== null && (
                    <>
                      <dt>Mensagens</dt>
                      <dd>{formatCount(totals.posts)}</dd>
                    </>
                  )}
                </dl>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default OnlineBlock;
