'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { AlertIcon, CheckIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import ToastHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

/**
 * The notice of the panel (saved, error, removed...). After a removal it
 * offers "Desfazer". The region is always in the DOM, so a screen reader
 * announces the text when it appears.
 */
const Toast = ({ editor }: IProps) => {
  const handles = useCssHandles(ToastHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const { notice } = editor;

  return (
    <div
      className={`${handles.portalEditorToast}${
        notice ? ` ${applyModifiers(handles.portalEditorToast, 'visible')}` : ''
      }${
        notice?.kind === 'error'
          ? ` ${applyModifiers(handles.portalEditorToast, 'error')}`
          : ''
      }`}
      role="status"
      aria-live="polite"
    >
      {notice && (notice.kind === 'ok' ? <CheckIcon /> : <AlertIcon />)}
      {notice?.text}
      {(notice?.undoRows || notice?.undoDuplicate) && (
        <button
          type="button"
          className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'ghost')} ${applyModifiers(shared.portalEditorButton, 'sm')} ${handles.portalEditorToastAction}`}
          onClick={editor.undo}
        >
          Desfazer
        </button>
      )}
    </div>
  );
};

export default Toast;
