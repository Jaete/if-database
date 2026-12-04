'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi, PortalStatusKind } from '../usePortalEditor';
import { formatWhen, joinNames } from '../format';
import ViewSwitch from '../ViewSwitch';
import {
  AlertIcon,
  ArchiveIcon,
  CheckIcon,
  DotsVerticalIcon,
  PencilIcon,
  SyncIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import PublishBarHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

const ICONS: Record<PortalStatusKind | 'saving', ReactNode> = {
  published: <CheckIcon />,
  draft: <ArchiveIcon />,
  unsaved: <PencilIcon />,
  conflict: <SyncIcon />,
  saving: <SyncIcon />,
  invalid: <AlertIcon />,
};

// The date comes from the server in UTC; the visitor's zone may differ from
// the one that rendered the HTML, so it is allowed to differ on hydration.
const When = ({ iso }: { iso?: string }) => (
  <time dateTime={iso} suppressHydrationWarning>
    {formatWhen(iso)}
  </time>
);

/** Barra fixa de publicação: estado do rascunho e as ações de salvar/publicar. */
const PublishBar = ({ editor }: IProps) => {
  const handles = useCssHandles(PublishBarHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const { status, server, mobile, busy } = editor;

  const button = (variant: 'primary' | 'secondary' | 'ghost') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)}`;

  const errorCount = editor.errors.length;
  const fromPublished = editor.changedFromPublishedNames;
  const { size } = editor;

  let title = '';
  let detail: ReactNode = null;
  if (busy === 'save') {
    title = 'Salvando…';
    detail = 'Guardando o rascunho. A home não muda.';
  } else if (status === 'conflict') {
    title = 'Conflito';
    detail = (
      <>
        {editor.conflict?.draftUpdatedBy ?? 'Outra pessoa'} salvou outro
        rascunho em <When iso={editor.conflict?.draftUpdatedAt} />, enquanto
        você editava.
      </>
    );
  } else if (status === 'invalid') {
    title = `${errorCount} ${errorCount === 1 ? 'erro impede' : 'erros impedem'} salvar`;
    detail = 'Corrija os campos marcados. Nada foi salvo ainda.';
  } else if (status === 'unsaved') {
    title = 'Alterações não salvas';
    detail = `Em ${joinNames(editor.unsavedSections)}. Ainda só neste navegador.`;
  } else if (status === 'draft') {
    title = 'Rascunho salvo, diferente do publicado';
    detail = (
      <>
        {fromPublished.length === 1
          ? '1 seção alterada'
          : `${fromPublished.length} seções alteradas`}
        : {joinNames(fromPublished)}
        {server?.draftUpdatedBy && (
          <>
            {' '}
            · salvo por {server.draftUpdatedBy} em{' '}
            <When iso={server.draftUpdatedAt} />
          </>
        )}
        {editor.autosavedAt && ' · salvo automaticamente'}
      </>
    );
  } else {
    title = 'Publicado';
    detail = (
      <>
        A home mostra esta versão
        {server?.publishedBy && server.publishedBy !== 'seed' && (
          <>
            {' '}
            · publicada por {server.publishedBy} em{' '}
            <When iso={server.publishedAt} />
          </>
        )}
      </>
    );
  }

  return (
    <div
      className={handles.portalEditorBar}
      role="region"
      aria-label="Publicação"
    >
      <div
        className={`${handles.portalEditorStatus} ${applyModifiers(handles.portalEditorStatus, status)}`}
        role="status"
        aria-live="polite"
      >
        <span className={handles.portalEditorStatusIcon}>
          {ICONS[busy === 'save' ? 'saving' : status]}
        </span>
        <span>
          <b className={handles.portalEditorStatusTitle}>{title}</b>
          <span className={handles.portalEditorStatusText}>{detail}</span>
          {size.warn && (
            <span className={handles.portalEditorStatusText}>
              {' '}
              · Tamanho da home: {size.kb} de {size.maxKb} KB
              {size.over ? ' (acima do limite: remova blocos ou itens)' : ''}
            </span>
          )}
        </span>
      </div>
      <div className={handles.portalEditorActions}>
        {!mobile && (
          <>
            <ViewSwitch view={editor.view} onChange={editor.setView} />
            <span
              className={handles.portalEditorSeparator}
              aria-hidden="true"
            />
          </>
        )}
        {mobile ? (
          <button
            type="button"
            className={button('secondary')}
            aria-label="Mais ações"
            aria-haspopup="dialog"
            onClick={() => editor.setSheet('more')}
          >
            <DotsVerticalIcon />
            Mais
          </button>
        ) : (
          <button
            type="button"
            className={button('ghost')}
            disabled={!editor.canDiscard}
            onClick={editor.requestDiscard}
          >
            {busy === 'discard' ? 'Descartando…' : 'Descartar rascunho'}
          </button>
        )}
        <button
          type="button"
          className={button('secondary')}
          disabled={!editor.canSave}
          title={
            status === 'conflict'
              ? 'Resolva o conflito antes de salvar'
              : undefined
          }
          onClick={editor.requestSave}
        >
          {busy === 'save'
            ? 'Salvando…'
            : mobile
              ? 'Salvar'
              : 'Salvar rascunho'}
        </button>
        <button
          type="button"
          className={button('primary')}
          disabled={!editor.canPublish}
          onClick={editor.requestPublish}
        >
          {busy === 'publish' ? 'Publicando…' : 'Publicar'}
        </button>
      </div>
    </div>
  );
};

export default PublishBar;
