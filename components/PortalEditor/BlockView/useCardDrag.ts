'use client';

import type { RefObject } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useSortableList, type IDragPoint } from '@/hooks/useSortableList';
import type { PortalEditorApi } from '../usePortalEditor';
import { moveItemTo } from '../listOps';
import PortalEditorHandles from '../handles';

interface ICard {
  id: string;
  title: string;
}

/** Drop position: the gap before card `gap` (`cards.length` = after the last). */
export interface ICardDrop {
  gap: number;
}

// How far above/below the list a drop still counts.
const SLACK = 32;

/**
 * Dragging the cards of a block to reorder its items. Items are plain list
 * entries, so the move itself is `moveItemTo` on the block's `items` path.
 */
export const useCardDrag = (
  editor: PortalEditorApi,
  listRef: RefObject<HTMLOListElement | null>,
  cards: ICard[],
  itemsPath: string
) => {
  const shared = useCssHandles(PortalEditorHandles);

  const resolve = (point: IDragPoint, key: string): ICardDrop | null => {
    const list = listRef.current;
    if (!list) return null;
    const box = list.getBoundingClientRect();
    if (
      point.x < box.left - SLACK ||
      point.x > box.right + SLACK ||
      point.y < box.top - SLACK ||
      point.y > box.bottom + SLACK
    ) {
      return null;
    }
    const els = [...list.querySelectorAll<HTMLElement>('[data-card]')];
    let gap = els.length;
    for (let i = 0; i < els.length; i += 1) {
      const rect = els[i].getBoundingClientRect();
      if (point.y < rect.top + rect.height / 2) {
        gap = i;
        break;
      }
    }
    const from = cards.findIndex((card) => card.id === key);
    // Right above or below itself changes nothing.
    if (from < 0 || gap === from || gap === from + 1) return null;
    return { gap };
  };

  const titleOf = (key: string) =>
    cards.find((card) => card.id === key)?.title.trim() || 'Item sem título';

  return useSortableList<ICardDrop>({
    resolve,
    labelOf: titleOf,
    hintOf: () => '',
    onStart: (key) =>
      editor.announce(
        `Arrastando ${titleOf(key)}. Mova o ponteiro até a nova posição; Esc cancela.`
      ),
    onTarget: (drop, key) => {
      if (!drop) return;
      const from = cards.findIndex((card) => card.id === key);
      const to = drop.gap > from ? drop.gap : drop.gap + 1;
      editor.announce(`Soltar na posição ${to} de ${cards.length}.`);
    },
    onDrop: (key, drop) => {
      const from = cards.findIndex((card) => card.id === key);
      if (from < 0) return;
      editor.changeListAt(itemsPath, (list) =>
        moveItemTo(list, from, drop.gap)
      );
      const to = drop.gap > from ? drop.gap - 1 : drop.gap;
      editor.announce(
        `${titleOf(key)} agora na posição ${to + 1} de ${cards.length}.`
      );
    },
    onCancel: () => editor.announce('Arrasto cancelado. Nada mudou.'),
    ghostClass: shared.portalEditorDragGhost,
    ghostNameClass: shared.portalEditorDragGhostName,
    ghostHintClass: shared.portalEditorDragGhostHint,
  });
};
