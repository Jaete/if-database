'use client';

import { useState } from 'react';
import type { IPortalRevisionMeta } from '@/services/portal.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { formatWhen } from '../format';
import ConfirmModal from '../../ConfirmModal';
import { AlertIcon, CheckIcon, HistoryIcon } from '../../Icons';
import PageState from '../../PageState';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import PortalEditorHandles from '../handles';
import HistoryHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

const SKELETON_ROWS = 4;

/** Histórico: as últimas publicações e restaurações, com "restaurar". */
const History = ({ editor }: IProps) => {
  const handles = useCssHandles(HistoryHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const [pending, setPending] = useState<IPortalRevisionMeta | null>(null);
  const { status, items, retry } = editor.history;
  const liveId = items.find(
    (item) =>
      item.action === 'publish' && item.rev === editor.server?.publishedRev
  )?.id;

  const button = (variant: 'secondary' | 'sm') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)}`;

  if (status === 'loading') {
    return (
      <div aria-busy="true">
        <SkeletonStatus>Carregando o histórico…</SkeletonStatus>
        <ol className={handles.portalEditorHistory}>
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <li
              key={index}
              className={`${handles.portalEditorHistoryRow} ${handles.portalEditorHistorySkeleton}`}
            >
              <span className={handles.portalEditorHistoryNumber}>
                <Skeleton>#00</Skeleton>
              </span>
              <span className={handles.portalEditorHistoryMain}>
                <b className={handles.portalEditorHistoryTitle}>
                  <Skeleton>Por alguém em 00/00/0000 às 00:00</Skeleton>
                </b>
                <span className={handles.portalEditorHistoryMeta}>
                  <Skeleton>Publicação</Skeleton>
                </span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não foi possível carregar o histórico"
        text="Confira a conexão e tente de novo. Nada foi perdido."
      >
        <button type="button" className={button('secondary')} onClick={retry}>
          Tentar de novo
        </button>
      </PageState>
    );
  }

  if (items.length === 0) {
    return (
      <PageState
        icon={<HistoryIcon />}
        title="Nenhuma publicação ainda"
        text="Quando alguém publicar, as versões aparecem aqui e podem ser restauradas como rascunho."
      />
    );
  }

  const when = (item: IPortalRevisionMeta) => formatWhen(item.at);

  return (
    <>
      <ol className={handles.portalEditorHistory}>
        {items.map((item) => {
          const live = item.id === liveId;
          return (
            <li
              key={item.id}
              className={`${handles.portalEditorHistoryRow}${
                live
                  ? ` ${applyModifiers(handles.portalEditorHistoryRow, 'live')}`
                  : ''
              }`}
            >
              <span
                className={handles.portalEditorHistoryNumber}
                title={`Revisão ${item.rev}`}
              >
                #{item.rev}
              </span>
              <span className={handles.portalEditorHistoryMain}>
                <b className={handles.portalEditorHistoryTitle}>
                  Por {item.by} em {when(item)}{' '}
                  {live && (
                    <span
                      className={`${shared.portalEditorPill} ${applyModifiers(shared.portalEditorPill, 'live')}`}
                    >
                      <CheckIcon />
                      no ar
                    </span>
                  )}
                </b>
                <span className={handles.portalEditorHistoryMeta}>
                  {item.action === 'publish'
                    ? 'Publicação'
                    : 'Restaurada como rascunho (não foi ao ar)'}
                </span>
              </span>
              {!live && (
                <button
                  type="button"
                  className={`${button('secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
                  disabled={!!editor.busy}
                  onClick={() => setPending(item)}
                >
                  <HistoryIcon />
                  {editor.busy === 'restore'
                    ? 'Restaurando…'
                    : 'Restaurar como rascunho'}
                </button>
              )}
            </li>
          );
        })}
      </ol>

      {pending && (
        <ConfirmModal
          isOpen
          onClose={() => setPending(null)}
          onConfirm={() => void editor.restoreRevision(pending.id)}
          title="Restaurar como rascunho?"
          message={`O rascunho passa a ser a versão de ${pending.by} de ${when(pending)}, e o rascunho de agora é substituído${editor.dirty ? ' (as alterações ainda não salvas no formulário também se perdem)' : ''}. A home do fórum não muda até alguém publicar.`}
          confirmLabel="Restaurar como rascunho"
          variant="danger"
        />
      )}
    </>
  );
};

export default History;
