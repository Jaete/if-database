'use client';

import { useState } from 'react';

import type {
  IPortalContent,
  IPortalDetail,
  IPortalIndexItem,
  PortalViewer,
} from '@/db/portal/portal';
import { buildIndex, type PortalHeadedBlock } from '@/lib/portalView';

// What the detail dialog is showing; `list` is set for the "Ver todas" indexes.
export interface IPortalDialog extends IPortalDetail {
  list?: IPortalIndexItem[];
}

export function usePortal(content: IPortalContent) {
  const [dialog, setDialog] = useState<IPortalDialog | null>(null);

  const openDetail = (entry: IPortalDetail) => setDialog(entry);

  const openIndex = (block: PortalHeadedBlock) => {
    const index = buildIndex(block);
    setDialog({
      label: content.eyebrow,
      title: index.title,
      list: index.items,
    });
  };

  // Nav items such as "Sistema 2.0" open a dialog instead of scrolling.
  const openSection = (key: string) => {
    const section = content.sections[key];
    if (!section) return;
    setDialog({
      label: content.eyebrow,
      title: section.title,
      copy: section.copy,
      action: section.action,
    });
  };

  const close = () => setDialog(null);

  // Nav items such as "Classes" open an app embed in a modal.
  const [viewer, setViewer] = useState<PortalViewer | null>(null);
  const openViewer = (key: PortalViewer) => setViewer(key);
  const closeViewer = () => setViewer(null);

  return {
    dialog,
    openDetail,
    openIndex,
    openSection,
    close,
    viewer,
    openViewer,
    closeViewer,
  };
}
