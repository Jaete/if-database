'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type {
  IAdventureList,
  INarratorOption,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  useAdventureAdmin,
  type AdventureAdminAccess,
} from './useAdventureAdmin';
import { AlertIcon, ClockIcon, LockIcon, PlusIcon } from '../Icons';
import InlineNotice from '../InlineNotice';
import PageState from '../PageState';
import AdventureCards from './AdventureCards';
import AdventureFilters from './AdventureFilters';
import AdventurePagination from './AdventurePagination';
import AdventureTable from './AdventureTable';
import CreateAdventureModal from './CreateAdventureModal';
import AdventureAdminHandles from './handles';
import '@/styles/components/adventureAdmin.scss';

interface IProps {
  /** First page for the default filters; null when the server did not send it. */
  initialList: IAdventureList | null;
  narrators: INarratorOption[] | null;
  access: AdventureAdminAccess;
  /** Admin linked to the forum: the only one who may change adventures. */
  canWrite: boolean;
  /** Topic of the adventure just deleted on the detail screen (`?excluida=`). */
  deletedTopic?: number | null;
}

const UNLINKED_HINT = 'Vincule sua conta do fórum para alterar aventuras.';

const AdventureAdmin = ({
  initialList,
  narrators,
  access,
  canWrite,
  deletedTopic = null,
}: IProps) => {
  const handles = useCssHandles(AdventureAdminHandles);
  const admin = useAdventureAdmin({ initialList, narrators, access, canWrite });
  const hint = useId();
  const [noticeOpen, setNoticeOpen] = useState(deletedTopic !== null);
  const notice =
    noticeOpen && deletedTopic !== null
      ? `Aventura do tópico #${deletedTopic} excluída.`
      : null;

  // The one-shot `?excluida=` signal is spent: a reload must not repeat it.
  useEffect(() => {
    if (deletedTopic !== null) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [deletedTopic]);
  const { phase, list, filters } = admin;

  // The empty-search card takes the list's place: keep the height the list had
  // so the page below does not jump when a search finds nothing.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useState(0);
  const showsList = phase === 'ready' && !!list && list.items.length > 0;
  useEffect(() => {
    const el = bodyRef.current;
    if (!showsList || !el) return;
    const observer = new ResizeObserver(() => {
      // 0 when the list is being unmounted: keep the last real height.
      if (el.offsetHeight > 0) setListHeight(el.offsetHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [showsList]);

  if (phase === 'denied') {
    return (
      <div className={handles.adventureAdmin}>
        <PageState
          icon={<LockIcon />}
          title="Esta página é da administração"
          text="Narradores cuidam das próprias aventuras no tópico do fórum, pelo quadro do [aventura]."
        >
          <Link
            href="/"
            className={`${handles.adventureAdminBtn} ${applyModifiers(handles.adventureAdminBtn, 'secondary')}`}
          >
            Voltar ao início
          </Link>
        </PageState>
      </div>
    );
  }

  const counts = list?.counts ?? null;
  const items = phase === 'loading' ? null : (list?.items ?? []);
  const filtered =
    filters.status !== 'all' || filters.xp !== 'all' || filters.applied !== '';
  const everything = counts ? counts.active + counts.finished : null;

  const button = (variant: 'primary' | 'secondary', big = false) =>
    `${handles.adventureAdminBtn} ${applyModifiers(handles.adventureAdminBtn, variant)}${
      big ? ` ${applyModifiers(handles.adventureAdminBtn, 'big')}` : ''
    }`;

  const newButton = (big: boolean) => (
    <button
      type="button"
      className={button('primary', big)}
      disabled={!admin.canWrite}
      aria-describedby={admin.canWrite ? undefined : hint}
      onClick={admin.openCreate}
    >
      <PlusIcon />
      Nova aventura
    </button>
  );

  let body: React.ReactNode;
  if (phase === 'error') {
    body = (
      <div
        className={`${handles.adventureAdminState} ${applyModifiers(handles.adventureAdminState, 'error')}`}
        role="alert"
      >
        <span className={handles.adventureAdminStateIcon}>
          <AlertIcon />
        </span>
        <h2 className={handles.adventureAdminStateTitle}>
          Não foi possível carregar as aventuras
        </h2>
        <p className={handles.adventureAdminStateText}>
          O servidor não respondeu. Nada foi alterado; confira a conexão e tente
          de novo.
        </p>
        <button
          type="button"
          className={button('secondary')}
          onClick={admin.retry}
        >
          Tentar de novo
        </button>
      </div>
    );
  } else if (phase === 'ready' && everything === 0 && !filtered) {
    body = (
      <div className={handles.adventureAdminState}>
        <span className={handles.adventureAdminOrnament} aria-hidden="true">
          ◆
        </span>
        <h2 className={handles.adventureAdminStateTitle}>
          Nenhuma aventura ainda
        </h2>
        <p className={handles.adventureAdminStateText}>
          Elas aparecem aqui quando um narrador inicia o [aventura] num tópico
          do fórum, ou quando você cria uma por esta página.
        </p>
        {newButton(false)}
      </div>
    );
  } else if (phase === 'ready' && items && items.length === 0) {
    body = (
      <div
        key="no-results"
        className={handles.adventureAdminStateSlot}
        style={listHeight > 0 ? { minHeight: listHeight } : undefined}
      >
        <div className={handles.adventureAdminState}>
          <span className={handles.adventureAdminOrnament} aria-hidden="true">
            ◆
          </span>
          <h2 className={handles.adventureAdminStateTitle}>
            Nenhuma aventura{filters.applied ? ` com “${filters.applied}”` : ''}
          </h2>
          <p className={handles.adventureAdminStateText}>
            Procure pelo título, pelo nome do narrador ou do personagem, ou pelo
            número do tópico.
            {(filters.status !== 'all' || filters.xp !== 'all') &&
              ' Há filtro de situação ou de XP ligado.'}
          </p>
          <button
            type="button"
            className={button('secondary')}
            onClick={admin.clearFilters}
          >
            Limpar busca e filtro
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div
        key="list"
        ref={bodyRef}
        className={`${handles.adventureAdminBody}${
          admin.refreshing
            ? ` ${applyModifiers(handles.adventureAdminBody, 'refreshing')}`
            : ''
        }`}
        aria-busy={items === null || admin.refreshing}
      >
        <AdventureTable items={items} />
        <AdventureCards items={items} />
        {phase === 'loading' && (
          <p role="status" className={handles.adventureAdminSrOnly}>
            Carregando aventuras…
          </p>
        )}
        {list && items && items.length > 0 && (
          <AdventurePagination
            page={filters.page}
            limit={list.limit}
            total={list.total}
            shown={items.length}
            onPage={admin.setPage}
          />
        )}
      </div>
    );
  }

  return (
    <div className={handles.adventureAdmin}>
      <header className={handles.adventureAdminHeader}>
        <div className={handles.adventureAdminHeading}>
          <h1 className={handles.adventureAdminTitle}>Aventuras</h1>
          <p className={handles.adventureAdminLead}>
            Todas as aventuras do fórum, de todos os narradores. Um tópico vale
            uma aventura.
          </p>
          <p className={handles.adventureAdminSummary} aria-live="polite">
            <b className={handles.adventureAdminNumber}>
              {counts ? counts.active : '…'}
            </b>{' '}
            em andamento
            <span className={handles.adventureAdminSep} aria-hidden="true">
              ·
            </span>
            <b className={handles.adventureAdminNumber}>
              {counts ? counts.finished : '…'}
            </b>{' '}
            finalizadas
            {counts && counts.xpPending > 0 && (
              <>
                <span className={handles.adventureAdminSep} aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className={handles.adventureAdminFlag}
                  aria-pressed={filters.xp === 'pending'}
                  title="Mostrar só as aventuras com entrega a caminho"
                  onClick={() => admin.toggleXp('pending')}
                >
                  <ClockIcon />
                  {counts.xpPending} com entrega a caminho
                </button>
              </>
            )}
            {counts && counts.xpFailed > 0 && (
              <>
                <span className={handles.adventureAdminSep} aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className={`${handles.adventureAdminFlag} ${applyModifiers(handles.adventureAdminFlag, 'error')}`}
                  aria-pressed={filters.xp === 'failed'}
                  title="Mostrar só as aventuras com entrega não concluída"
                  onClick={() => admin.toggleXp('failed')}
                >
                  <AlertIcon />
                  {counts.xpFailed} com entrega não concluída
                </button>
              </>
            )}
          </p>
        </div>
        <div className={handles.adventureAdminCreate}>
          {newButton(true)}
          {!admin.canWrite && (
            <p id={hint} className={handles.adventureAdminHint}>
              {UNLINKED_HINT}
            </p>
          )}
        </div>
      </header>

      {notice && (
        <div className={handles.adventureAdminNotice}>
          <InlineNotice tone="success" onDismiss={() => setNoticeOpen(false)}>
            {notice}
          </InlineNotice>
        </div>
      )}

      {phase !== 'error' && (
        <AdventureFilters
          status={filters.status}
          counts={counts}
          query={filters.query}
          sort={filters.sort}
          onStatus={admin.setStatus}
          onQuery={admin.setQuery}
          onSort={admin.setSort}
        />
      )}

      {body}

      {admin.createOpen && (
        <CreateAdventureModal
          onClose={admin.closeCreate}
          narrators={admin.narrators}
        />
      )}
    </div>
  );
};

export default AdventureAdmin;
