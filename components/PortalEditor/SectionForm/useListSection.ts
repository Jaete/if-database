'use client';

import type { PortalEditorApi } from '../usePortalEditor';
import { moveItem, newItemId, removeItem } from '../listOps';
import { getIn } from '../paths';

/**
 * The props every `ListEditor` of a section shares (add, move, remove...).
 * `path` is the list in the content: `rows.2.blocks.0.items`, `socials`.
 */
export const useListSection = <T extends { id: string }>(
  editor: PortalEditorApi,
  path: string,
  idPrefix: string,
  blank: () => Omit<T, 'id'>
) => {
  const items = (getIn(editor.content, path) as T[] | undefined) ?? [];

  return {
    items,
    openIds: editor.openIds,
    onToggle: editor.toggleItem,
    errorCount: (_: T, index: number) => editor.errorsInItem(path, index),
    onAdd: () => {
      const item = { id: newItemId(idPrefix), ...blank() } as T;
      editor.changeListAt<T>(path, (list) => [...list, item]);
      editor.openItem(item.id);
    },
    onMove: (index: number, delta: -1 | 1) =>
      editor.changeListAt<T>(path, (list) => moveItem(list, index, delta)),
    onRemove: (index: number) =>
      editor.changeListAt<T>(path, (list) => removeItem(list, index)),
  };
};
