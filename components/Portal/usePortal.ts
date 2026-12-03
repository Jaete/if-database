'use client';

import { useState } from 'react';

import type { IPortalContent, IPortalDetail } from '@/db/portal/portal';
import type { IPortalIndexItem, PortalIndexKey } from '@/db/portal/portal';
import { buildIndex } from '@/lib/portalView';

// What the detail dialog is showing; `list` is set for the "Ver todas" indexes.
export interface IPortalDialog extends IPortalDetail {
  list?: IPortalIndexItem[];
}

export function usePortal(content: IPortalContent) {
  const [dialog, setDialog] = useState<IPortalDialog | null>(null);

  const openDetail = (entry: IPortalDetail) => setDialog(entry);

  const openIndex = (key: PortalIndexKey) => {
    const index = buildIndex(content, key);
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

  return { dialog, openDetail, openIndex, openSection, close };
}
