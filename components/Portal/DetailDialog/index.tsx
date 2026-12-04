'use client';

import { useEffect, useRef } from 'react';

import type { IPortalDetail } from '@/db/portal/portal';
import type { IPortalDialog } from '../usePortal';

import { useCssHandles } from '@/hooks/useCssHandles';
import { resolvePortalHref, topicRowLink } from '@/lib/portalView';

import ListRow from '../ListRow';
import PortalDetailDialogHandles from './handles';

interface IProps {
  entry: IPortalDialog | null;
  forumOrigin: string;
  onSelect: (detail: IPortalDetail) => void;
  onClose: () => void;
}

const DetailDialog = ({ entry, forumOrigin, onSelect, onClose }: IProps) => {
  const handles = useCssHandles(PortalDetailDialogHandles);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // The native dialog is the source of truth for open/closed; state only
  // decides when to call showModal()/close(). Esc closes natively and onClose
  // syncs the state back.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (entry && !dialog.open) dialog.showModal();
    else if (!entry && dialog.open) dialog.close();
    // Switching from an index row to its detail unmounts the focused row.
    else if (entry && !dialog.contains(document.activeElement)) {
      closeRef.current?.focus();
    }
  }, [entry]);

  const link = entry?.action
    ? resolvePortalHref(entry.action.href, forumOrigin)
    : null;

  return (
    <dialog
      ref={dialogRef}
      className={handles.portalDialog}
      aria-labelledby="portal-detail-title"
      onClose={onClose}
    >
      <form method="dialog" className={handles.portalDialogClose}>
        <button
          ref={closeRef}
          className={handles.portalDialogCloseButton}
          aria-label="Fechar"
        >
          ×
        </button>
      </form>
      <p className={handles.portalDialogLabel}>{entry?.label}</p>
      <h2 id="portal-detail-title" className={handles.portalDialogTitle}>
        {entry?.title}
      </h2>
      {entry?.copy && <p className={handles.portalDialogCopy}>{entry.copy}</p>}
      {entry?.list && (
        <div className={handles.portalDialogList}>
          {entry.list.map((item, index) => (
            <ListRow
              key={`${index}-${item.name}`}
              variant="compact"
              title={item.name}
              summary={item.subtitle}
              link={topicRowLink(item.action?.href, forumOrigin)}
              onSelect={() =>
                onSelect({
                  label: item.subtitle,
                  title: item.name,
                  copy: item.copy,
                  action: item.action,
                })
              }
            />
          ))}
        </div>
      )}
      {entry?.action && link && link.kind !== 'pending' && (
        <a
          className={handles.portalDialogLink}
          href={link.href}
          {...(link.kind !== 'anchor' && {
            target: link.target,
            rel: link.rel,
          })}
          onClick={onClose}
        >
          {entry.action.label}
        </a>
      )}
    </dialog>
  );
};

export default DetailDialog;
