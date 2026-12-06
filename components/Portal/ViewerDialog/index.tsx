'use client';

import type { PortalViewer } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useViewerDialog } from './useViewerDialog';

import CloseIcon from '@/components/Icons/CloseIcon';
import PortalViewerDialogHandles from './handles';

interface IProps {
  viewer: PortalViewer | null;
  onClose: () => void;
}

/** App embed (classes, grimório, raças…) in a modal, like the forum's class-modal.js. */
const ViewerDialog = ({ viewer, onClose }: IProps) => {
  const handles = useCssHandles(PortalViewerDialogHandles);
  const { dialogRef, frameRef, src, label, loaded, inner, onLoad } =
    useViewerDialog(viewer, onClose);

  return (
    <dialog
      ref={dialogRef}
      className={`${handles.portalViewer}${loaded ? ` ${handles.portalViewer}--loaded` : ''}${inner ? ` ${handles.portalViewer}--inner` : ''}`}
      aria-label={label}
      onClose={onClose}
    >
      <form method="dialog" className={handles.portalViewerClose}>
        <button className={handles.portalViewerCloseButton} aria-label="Fechar">
          <CloseIcon />
        </button>
      </form>
      <div className={handles.portalViewerLoading} aria-hidden="true">
        <span className={handles.portalViewerSpinner} />
        Carregando...
      </div>
      {src && (
        <iframe
          key={src}
          ref={frameRef}
          className={handles.portalViewerFrame}
          src={src}
          // aria-label, not title: a title shows as a tooltip over the whole embed.
          aria-label={label}
          onLoad={onLoad}
        />
      )}
    </dialog>
  );
};

export default ViewerDialog;
