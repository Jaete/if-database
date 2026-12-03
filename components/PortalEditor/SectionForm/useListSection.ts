'use client';

import type { IPortalContent } from '@/db/portal/portal';
import type { PortalEditorApi } from '../usePortalEditor';
import { moveItem, newItemId, removeItem } from '../listOps';

type ListKey =
  | 'steps'
  | 'regions'
  | 'quests'
  | 'news'
  | 'events'
  | 'characters'
  | 'topics'
  | 'socials';

/** The props every `ListEditor` of a section shares (add, move, remove...). */
export const useListSection = <T extends { id: string }>(
  editor: PortalEditorApi,
  key: ListKey,
  idPrefix: string,
  blank: () => Omit<T, 'id'>
) => {
  const items = editor.content![key as keyof IPortalContent] as unknown as T[];

  return {
    items,
    openIds: editor.openIds,
    onToggle: editor.toggleItem,
    errorCount: (_: T, index: number) => editor.errorsInItem(key, index),
    onAdd: () => {
      const item = { id: newItemId(idPrefix), ...blank() } as T;
      editor.changeList<T>(key, (list) => [...list, item]);
      editor.openItem(item.id);
    },
    onMove: (index: number, delta: -1 | 1) =>
      editor.changeList<T>(key, (list) => moveItem(list, index, delta)),
    onRemove: (index: number) =>
      editor.changeList<T>(key, (list) => removeItem(list, index)),
  };
};
