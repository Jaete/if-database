'use client';

import { Fragment, useState } from 'react';
import type { IPortalContent, PortalFeedKey } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { cleanForumTitle } from '@/lib/forumRss';
import { formatFeedDate } from '@/lib/portalFeedApply';
import { PORTAL_FEED_LIMITS, type IForumTopicEntry } from '@/lib/portalFeeds';
import {
  ageLabel,
  feedView,
  includedTopicIds,
  toggleExclude,
  topicWhen,
} from '../feedSource';
import {
  AlertIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
  RefreshIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import { useFeedPreview } from './useFeedPreview';
import ForumPreviewHandles from './handles';
import '@/styles/components/forumPreview.scss';

interface IProps {
  /** DOM id of the list (the path error focus lands here). */
  id: string;
  label: string;
  feed: PortalFeedKey;
  block: { id: string };
  /** The whole content: the real rules say what the home would show. */
  content: IPortalContent;
  /** Hidden topic ids (`source.exclude`). */
  exclude: readonly number[];
  /** How many rows the home shows before "Ver todas". */
  homeCount: number;
  onChange: (exclude: number[]) => void;
  error?: string | null;
}

const ROW_SKELETON = [78, 60, 85, 52, 70];

/**
 * "Agora no fórum": what the feed gives now, topic by topic, with Ocultar /
 * Mostrar. Only the ids of the hidden topics are stored; the topics
 * themselves never enter the content.
 */
const ForumPreview = ({
  id,
  label,
  feed,
  block,
  content,
  exclude,
  homeCount,
  onChange,
  error,
}: IProps) => {
  const handles = useCssHandles(ForumPreviewHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const preview = useFeedPreview(feed);
  const [showRest, setShowRest] = useState(false);
  const { status, snapshot, now } = preview;
  const statusId = `${id}-status`;

  const included = snapshot
    ? includedTopicIds(content, block.id, snapshot)
    : new Set<number>();
  const view = feedView(snapshot?.entries ?? [], exclude, included, homeCount);
  const atCap = exclude.length >= PORTAL_FEED_LIMITS.exclude.max;

  const button = `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`;
  const refreshText = preview.refreshing
    ? 'Atualizando'
    : preview.cooldown > 0
      ? `Aguarde ${preview.cooldown} s`
      : 'Atualizar';

  const renderRow = (entry: IForumTopicEntry, hidden: boolean) => {
    const title = cleanForumTitle(entry.rawTitle);
    const verb = hidden ? 'Mostrar' : 'Ocultar';
    return (
      <li
        key={entry.topicId}
        className={`${handles.forumPreviewRow}${
          hidden ? ` ${applyModifiers(handles.forumPreviewRow, 'off')}` : ''
        }`}
      >
        <span className={handles.forumPreviewText}>
          <span className={handles.forumPreviewTitle}>{title}</span>
          <span className={handles.forumPreviewMeta}>
            {entry.category && <span>{entry.category}</span>}
            {entry.category && entry.author && (
              <span className={handles.forumPreviewSep} aria-hidden="true">
                ·
              </span>
            )}
            {entry.author && <span>{entry.author}</span>}
            <span className={handles.forumPreviewSep} aria-hidden="true">
              ·
            </span>
            <time
              dateTime={entry.lastPostAt}
              title={formatFeedDate(entry.lastPostAt)}
            >
              {topicWhen(entry.lastPostAt, now)}
            </time>
            {hidden && <span className={handles.forumPreviewTag}>Oculto</span>}
          </span>
        </span>
        <button
          type="button"
          className={handles.forumPreviewHide}
          aria-pressed={hidden}
          aria-label={`Ocultar do portal: ${title}`}
          disabled={!hidden && atCap}
          onClick={() => onChange(toggleExclude(exclude, entry.topicId))}
        >
          {hidden ? <EyeIcon /> : <EyeOffIcon />}
          <span className={handles.forumPreviewHideText}>{verb}</span>
        </button>
      </li>
    );
  };

  const counts =
    status === 'ok' || (status === 'error' && snapshot)
      ? `${view.shown} de ${snapshot?.entries.length ?? 0}${
          view.hiddenCount > 0
            ? ` · ${view.hiddenCount} ${view.hiddenCount === 1 ? 'oculto' : 'ocultos'}`
            : ''
        }`
      : '';

  let statusText = '';
  if (status === 'loading') statusText = 'Buscando no fórum…';
  else if (status === 'empty') statusText = 'Nada encontrado';
  else if (status === 'ok' && snapshot) statusText = 'Lista atualizada';
  // Relative time ticks every 30 s: it stays out of the live region.
  const ageText =
    snapshot && (status === 'ok' || status === 'empty')
      ? `Atualizado ${ageLabel(snapshot.fetchedAt, now)}`
      : '';

  return (
    <div className={handles.forumPreview} id={id} tabIndex={-1}>
      <div className={handles.forumPreviewHead}>
        <span className={handles.forumPreviewLabel}>{label}</span>
        <span className={handles.forumPreviewCount}>{counts}</span>
        <button
          type="button"
          className={button}
          disabled={preview.refreshing || preview.cooldown > 0}
          onClick={preview.refresh}
        >
          {preview.refreshing ? (
            <span className={handles.forumPreviewSpin} aria-hidden="true" />
          ) : (
            <RefreshIcon />
          )}
          {refreshText}
        </button>
      </div>

      {/* Polite region: only state transitions, never the ticking age. */}
      <div aria-live="polite" id={statusId}>
        {status !== 'error' && (
          <p
            className={`${handles.forumPreviewStatus} ${applyModifiers(
              handles.forumPreviewStatus,
              status
            )}`}
          >
            {status === 'loading' ? (
              <span className={handles.forumPreviewSpin} aria-hidden="true" />
            ) : (
              <i className={handles.forumPreviewDot} aria-hidden="true" />
            )}
            {statusText}
          </p>
        )}
        {preview.notice && (
          <p className={handles.forumPreviewNote}>{preview.notice}</p>
        )}
      </div>
      {ageText && <p className={handles.forumPreviewNote}>{ageText}</p>}

      {status === 'error' && (
        <div
          className={`${handles.forumPreviewMessage} ${applyModifiers(
            handles.forumPreviewMessage,
            'error'
          )}`}
          role="alert"
        >
          <AlertIcon />
          <div>
            <p>
              <b>O fórum não respondeu:</b> a home mostra o último resultado bom
              ou os itens de reserva.
            </p>
          </div>
        </div>
      )}
      {status === 'error' && snapshot && (
        <p className={handles.forumPreviewNote}>
          Último resultado bom: {ageLabel(snapshot.fetchedAt, now)}, com{' '}
          {view.shown} {view.shown === 1 ? 'tópico' : 'tópicos'} na home.
        </p>
      )}

      {status === 'loading' && (
        <ul
          className={`${handles.forumPreviewList} ${handles.forumPreviewSkeleton}`}
          aria-busy="true"
          aria-label="Carregando tópicos"
        >
          {ROW_SKELETON.map((width) => (
            <li key={width} className={handles.forumPreviewRow}>
              <span className={handles.forumPreviewText}>
                <span
                  className={handles.forumPreviewBar}
                  style={{ width: `${width}%` }}
                />
                <span
                  className={handles.forumPreviewBar}
                  style={{ width: `${width - 30}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      {status === 'empty' && (
        <div className={handles.forumPreviewMessage}>
          <InfoIcon />
          <p>Nenhum tópico encontrado: a home mostra os itens de reserva.</p>
        </div>
      )}

      {snapshot && (status === 'ok' || status === 'error') && (
        <>
          {status === 'error' && (
            <p className={handles.forumPreviewOld}>
              Último resultado bom · o que a home mostra agora
            </p>
          )}
          {view.shown === 0 && (
            <div className={handles.forumPreviewMessage}>
              <InfoIcon />
              <p>
                Todos os tópicos estão ocultos: a home mostra os itens de
                reserva.
              </p>
            </div>
          )}
          <ul
            className={handles.forumPreviewList}
            aria-label="Tópicos que vêm do fórum"
          >
            {view.rows.map((row, index) => (
              <Fragment key={row.entry.topicId}>
                {view.cutAt === index && (
                  <li className={handles.forumPreviewCut} aria-hidden="true">
                    acima, na home · abaixo, só em “Ver todas”
                  </li>
                )}
                {renderRow(row.entry, row.hidden)}
              </Fragment>
            ))}
            {view.rest.length > 0 && (
              <li>
                <button
                  type="button"
                  className={handles.forumPreviewRest}
                  aria-expanded={showRest}
                  onClick={() => setShowRest((open) => !open)}
                >
                  <ChevronDownIcon />
                  {showRest ? 'Esconder' : 'Mostrar'} os {view.rest.length}{' '}
                  {view.rest.length === 1 ? 'tópico' : 'tópicos'} que ficam de
                  fora pela quantidade
                </button>
              </li>
            )}
            {showRest && view.rest.length > 0 && (
              <>
                <li className={handles.forumPreviewCut} aria-hidden="true">
                  abaixo, fora da quantidade: não aparecem
                </li>
                {view.rest.map((entry) => renderRow(entry, false))}
              </>
            )}
          </ul>
          {atCap && (
            <p className={handles.forumPreviewNote}>
              Já são {PORTAL_FEED_LIMITS.exclude.max} tópicos ocultos, o máximo.
              Mostre um para ocultar outro.
            </p>
          )}
        </>
      )}
      {error && (
        <p className={handles.forumPreviewNote} role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export default ForumPreview;
