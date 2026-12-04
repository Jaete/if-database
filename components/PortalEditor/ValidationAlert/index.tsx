'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { screenName } from '../sections';
import { AlertIcon } from '../../Icons';
import ConflictAlertHandles from '../ConflictAlert/handles';
import ValidationAlertHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Lista de erros que impedem salvar; cada um leva ao campo e o foca. */
const ValidationAlert = ({ editor }: IProps) => {
  const handles = useCssHandles(ValidationAlertHandles);
  const alert = useCssHandles(ConflictAlertHandles);
  const { errors } = editor;
  if (!editor.showErrors || errors.length === 0) return null;

  return (
    <div
      className={`${alert.portalEditorAlert} ${applyModifiers(alert.portalEditorAlert, 'error')}`}
      role="alert"
    >
      <AlertIcon />
      <div className={alert.portalEditorAlertBody}>
        <p className={alert.portalEditorAlertText}>
          <b>
            Corrija{' '}
            {errors.length === 1
              ? 'o campo abaixo'
              : `os ${errors.length} campos abaixo`}{' '}
            para salvar ou publicar.
          </b>
        </p>
        <ul className={handles.portalEditorErrors}>
          {errors.map((error, index) => (
            <li key={`${error.path}|${error.message}`}>
              {error.section ? (
                <button
                  type="button"
                  id={index === 0 ? 'portal-validation-first' : undefined}
                  className={handles.portalEditorErrorLink}
                  onClick={() => editor.goToError(error)}
                >
                  {screenName(error.section, editor.content)} › {error.label}
                </button>
              ) : (
                <span>{error.label}</span>
              )}{' '}
              <span className={handles.portalEditorErrorMessage}>
                · {error.message}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default ValidationAlert;
