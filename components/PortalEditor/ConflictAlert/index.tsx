'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { formatWhen } from '../format';
import { EyeIcon, SyncIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import ConflictAlertHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Outra pessoa salvou o rascunho enquanto você editava: três saídas. */
const ConflictAlert = ({ editor }: IProps) => {
  const handles = useCssHandles(ConflictAlertHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const { conflict } = editor;
  if (!conflict) return null;

  const who = conflict.draftUpdatedBy ?? 'Outra pessoa';
  const button = (variant: 'secondary' | 'ghost') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)} ${applyModifiers(shared.portalEditorButton, 'sm')}`;

  return (
    <div
      className={`${handles.portalEditorAlert} ${applyModifiers(handles.portalEditorAlert, 'error')}`}
      role="alert"
    >
      <SyncIcon />
      <div className={handles.portalEditorAlertBody}>
        <p className={handles.portalEditorAlertText}>
          {editor.stale && <b>Esta aba está desatualizada. </b>}
          <b>
            {who} salvou outro rascunho
            {conflict.draftUpdatedAt && (
              <>
                {' '}
                em{' '}
                <time
                  dateTime={conflict.draftUpdatedAt}
                  suppressHydrationWarning
                >
                  {formatWhen(conflict.draftUpdatedAt)}
                </time>
              </>
            )}
          </b>{' '}
          {editor.stale
            ? 'depois que você abriu o painel'
            : 'enquanto você editava'}
          . Nada do que você escreveu foi perdido: continua no formulário, ainda
          não salvo.
        </p>
        <div className={handles.portalEditorAlertActions}>
          <button
            type="button"
            className={button('secondary')}
            onClick={() => editor.setDialog('diff')}
          >
            <EyeIcon />
            Ver mudanças
          </button>
          <button
            type="button"
            className={button('ghost')}
            onClick={() => editor.setDialog('reload')}
          >
            <SyncIcon />
            Recarregar a versão de {who}
          </button>
          <button
            type="button"
            className={button('ghost')}
            disabled={editor.busy !== null}
            onClick={() => editor.setDialog('overwrite')}
          >
            Salvar a minha por cima
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConflictAlert;
