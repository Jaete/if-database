'use client';

import type { ReactNode } from 'react';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { HomeEditorApi, HomeStatus } from '../useHomeEditor';
import { formatWhen } from '../../PortalEditor/format';
import {
  AlertIcon,
  ArchiveIcon,
  CheckIcon,
  PencilIcon,
  SyncIcon,
} from '../../Icons';
import PortalEditorHandles from '../../PortalEditor/handles';
import PublishBarHandles from '../../PortalEditor/PublishBar/handles';
import ConflictAlertHandles from '../../PortalEditor/ConflictAlert/handles';

interface IProps {
  editor: HomeEditorApi;
}

const ICONS: Record<HomeStatus, ReactNode> = {
  published: <CheckIcon />,
  draft: <ArchiveIcon />,
  unsaved: <PencilIcon />,
  invalid: <AlertIcon />,
  conflict: <SyncIcon />,
};

// The date comes from the server in UTC; the visitor's zone may differ.
const Stamp = ({ by, iso }: { by?: string; iso?: string }) =>
  by && by !== 'seed' ? (
    <>
      {' '}
      por {by} em{' '}
      <time dateTime={iso} suppressHydrationWarning>
        {formatWhen(iso)}
      </time>
    </>
  ) : null;

/**
 * Publication state, its actions and the problems that block them. Styled by
 * the portal editor classes, so it has no handles of its own.
 */
const Bar = ({ editor }: IProps) => {
  const handles = useCssHandles(PublishBarHandles);
  const alert = useCssHandles(ConflictAlertHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const { status, server, busy, conflict, errors, failure } = editor;

  const button = (variant: 'primary' | 'secondary' | 'ghost') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)}`;
  const alertClass = `${alert.portalEditorAlert} ${applyModifiers(alert.portalEditorAlert, 'error')}`;
  const theirs = conflict?.draftUpdatedBy ?? 'Outra pessoa';

  const text: Record<HomeStatus, [string, ReactNode]> = {
    published: [
      'Publicado',
      <>
        A tela inicial mostra esta versão
        <Stamp by={server?.publishedBy} iso={server?.publishedAt} />
      </>,
    ],
    draft: [
      'Rascunho salvo, diferente do publicado',
      <>
        Só os editores veem
        <Stamp by={server?.draftUpdatedBy} iso={server?.draftUpdatedAt} />
      </>,
    ],
    unsaved: ['Alterações não salvas', 'Ainda só neste navegador.'],
    invalid: ['Não foi possível salvar', 'Veja o problema abaixo.'],
    conflict: ['Conflito', 'Outro rascunho foi salvo enquanto você editava.'],
  };
  const [title, detail] =
    busy === 'save' ? ['Salvando…', 'Guardando o rascunho.'] : text[status];

  return (
    <>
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
            {ICONS[status]}
          </span>
          <span>
            <b className={handles.portalEditorStatusTitle}>{title}</b>
            <span className={handles.portalEditorStatusText}>{detail}</span>
          </span>
        </div>
        <div className={handles.portalEditorActions}>
          <button
            type="button"
            className={button('ghost')}
            disabled={!editor.canDiscard}
            onClick={() => editor.setDialog('discard')}
          >
            {busy === 'discard' ? 'Descartando…' : 'Descartar'}
          </button>
          <button
            type="button"
            className={button('secondary')}
            disabled={!editor.canSave}
            onClick={editor.save}
          >
            {busy === 'save' ? 'Salvando…' : 'Salvar rascunho'}
          </button>
          <button
            type="button"
            className={button('primary')}
            disabled={!editor.canPublish}
            onClick={() => editor.setDialog('publish')}
          >
            {busy === 'publish' ? 'Publicando…' : 'Publicar'}
          </button>
        </div>
      </div>

      {conflict && (
        <div className={alertClass} role="alert">
          <SyncIcon />
          <div className={alert.portalEditorAlertBody}>
            <p className={alert.portalEditorAlertText}>
              <b>
                {theirs} salvou outro rascunho
                {conflict.draftUpdatedAt && (
                  <> em {formatWhen(conflict.draftUpdatedAt)}</>
                )}
                .
              </b>{' '}
              O que você mudou continua na tela, ainda não salvo.
            </p>
            <div className={alert.portalEditorAlertActions}>
              <button
                type="button"
                className={button('secondary')}
                onClick={() => editor.setDialog('reload')}
              >
                Recarregar a versão de {theirs}
              </button>
              <button
                type="button"
                className={button('ghost')}
                disabled={busy !== null}
                onClick={() => editor.setDialog('overwrite')}
              >
                Salvar a minha por cima
              </button>
            </div>
          </div>
        </div>
      )}

      {(failure || errors.length > 0) && (
        <div className={alertClass} role="alert">
          <AlertIcon />
          <div className={alert.portalEditorAlertBody}>
            {failure && (
              <p className={alert.portalEditorAlertText}>{failure}</p>
            )}
            {errors.map((error) => (
              <p
                key={`${error.path}:${error.message}`}
                className={alert.portalEditorAlertText}
              >
                <b>{error.path}:</b> {error.message}
              </p>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default Bar;
