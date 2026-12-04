'use client';

import type { RefObject } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useSortableList, type IDragPoint } from '@/hooks/useSortableList';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockNames } from '../sections';
import { gapToIndex, placeBlock, type PlaceTarget } from '../rows';
import PortalEditorHandles from '../handles';
import type { ITreeNode } from './useHomeTree';

/** Where the drop indicator goes: a node, and which part of it. */
export interface IDropMark {
  nodeKey: string;
  mode: 'into' | 'before' | 'after';
}

export type TreeDrop = (
  | { kind: 'place'; target: PlaceTarget }
  | { kind: 'row'; rowId: string; gap: number; to: number }
) & { mark: IDropMark; hint: string };

// Parts of a node (top to bottom) that count as "between rows".
const EDGE_BEFORE = 0.3;
const EDGE_AFTER = 0.7;
// How far above/below the home nodes a drop still counts as the first/last gap.
const SLACK = 24;

interface IUnit {
  rowIndex: number;
  nodes: ITreeNode[];
}

/**
 * Dragging in the tree: rows reorder; a block lands in an empty slot of a pair,
 * between rows (new single row), onto a loose block (new pair) or onto a block
 * of a full pair (they swap). The rules themselves live in `rows.ts`
 * (`placeBlock`/`moveRow`); this only turns the pointer into a target.
 */
export const useTreeDrag = (
  editor: PortalEditorApi,
  treeRef: RefObject<HTMLDivElement | null>,
  nodes: ITreeNode[],
  onDropped: (nodeKey: string) => void
) => {
  const shared = useCssHandles(PortalEditorHandles);
  const byKey = new Map(nodes.map((node) => [node.key, node]));

  const resolve = (point: IDragPoint, key: string): TreeDrop | null => {
    const tree = treeRef.current;
    const content = editor.content;
    if (!tree || !content) return null;
    const { rows } = content;
    const dragged = byKey.get(key);
    if (!dragged) return null;
    const box = tree.getBoundingClientRect();
    if (
      point.x < box.left ||
      point.x > box.right ||
      point.y < box.top - SLACK ||
      point.y > box.bottom + SLACK
    ) {
      return null;
    }

    // Home nodes with their rects, grouped by row.
    const home = nodes.filter((node) => node.group === 'home');
    const rects = new Map<string, DOMRect>();
    for (const node of home) {
      const el = tree.querySelector<HTMLElement>(`[data-node="${node.key}"]`);
      if (el) rects.set(node.key, el.getBoundingClientRect());
    }
    const units: IUnit[] = [];
    for (const node of home) {
      if (!rects.has(node.key)) continue;
      const rowIndex = rows.findIndex((r) => r.id === node.rowId);
      const last = units[units.length - 1];
      if (last && last.rowIndex === rowIndex) last.nodes.push(node);
      else units.push({ rowIndex, nodes: [node] });
    }
    if (units.length === 0) return null;

    const firstRect = rects.get(units[0].nodes[0].key)!;
    const lastUnit = units[units.length - 1];
    const lastRect = rects.get(lastUnit.nodes[lastUnit.nodes.length - 1].key)!;
    if (point.y < firstRect.top - SLACK || point.y > lastRect.bottom + SLACK) {
      return null;
    }

    // The node whose band (up to the next node's top) holds the pointer.
    let hit = home.find((node) => rects.has(node.key))!;
    for (const node of home) {
      const rect = rects.get(node.key);
      if (rect && point.y >= rect.top) hit = node;
    }
    const rect = rects.get(hit.key)!;
    const fraction = Math.min(
      1,
      Math.max(0, (point.y - rect.top) / Math.max(1, rect.height))
    );
    const unit = units.find((u) => u.nodes.includes(hit))!;
    const unitIndex = units.indexOf(unit);
    const lastOfUnit = unit.nodes[unit.nodes.length - 1] === hit;

    const gapMark = (gap: number): IDropMark => {
      if (gap < rows.length) {
        const next = units.find((u) => u.rowIndex === gap) ?? units[unitIndex];
        return { nodeKey: next.nodes[0].key, mode: 'before' };
      }
      return {
        nodeKey: lastUnit.nodes[lastUnit.nodes.length - 1].key,
        mode: 'after',
      };
    };

    // Rows (pairs) reorder as a whole: only the gaps between rows count.
    if (dragged.kind === 'row' && dragged.rowId) {
      const top = rects.get(unit.nodes[0].key)!;
      const bottom = rects.get(unit.nodes[unit.nodes.length - 1].key)!;
      const gap =
        point.y < (top.top + bottom.bottom) / 2
          ? unit.rowIndex
          : unit.rowIndex + 1;
      const to = gapToIndex(rows, dragged.rowId, gap);
      const from = rows.findIndex((r) => r.id === dragged.rowId);
      if (to === from) return null;
      return {
        kind: 'row',
        rowId: dragged.rowId,
        gap,
        to,
        mark: gapMark(gap),
        hint: 'Mover linha',
      };
    }

    if (dragged.kind !== 'block' || !dragged.blockId) return null;
    const blockId = dragged.blockId;

    const asGap = (gap: number): TreeDrop => ({
      kind: 'place',
      target: { kind: 'gap', index: gap },
      mark: gapMark(gap),
      hint: 'Nova linha única',
    });

    let drop: TreeDrop | null = null;
    if (hit.kind === 'row') {
      // Header of a pair: its upper half is "before the pair"; an open pair's
      // lower half is the start of its children (nothing), a closed one's is
      // "after".
      if (fraction < 0.5) drop = asGap(unit.rowIndex);
      else if (!hit.expanded) drop = asGap(unit.rowIndex + 1);
    } else if (hit.level === 1) {
      // A loose block: edges are gaps, the middle makes a pair with it.
      if (fraction < EDGE_BEFORE) drop = asGap(unit.rowIndex);
      else if (fraction > EDGE_AFTER) drop = asGap(unit.rowIndex + 1);
      else if (hit.blockId && hit.blockId !== blockId) {
        drop = {
          kind: 'place',
          target: { kind: 'block', blockId: hit.blockId, side: 1 },
          mark: { nodeKey: hit.key, mode: 'into' },
          hint: 'Criar dupla',
        };
      }
    } else if (lastOfUnit && fraction > EDGE_AFTER) {
      drop = asGap(unit.rowIndex + 1);
    } else if (hit.kind === 'slot' && hit.rowId) {
      drop = {
        kind: 'place',
        target: { kind: 'slot', rowId: hit.rowId, side: hit.side ?? 1 },
        mark: { nodeKey: hit.key, mode: 'into' },
        hint: 'Soltar no encaixe',
      };
    } else if (hit.kind === 'block' && hit.blockId && hit.blockId !== blockId) {
      drop = {
        kind: 'place',
        target: { kind: 'block', blockId: hit.blockId, side: hit.side ?? 1 },
        mark: { nodeKey: hit.key, mode: 'into' },
        hint: 'Trocar de lugar',
      };
    }

    // Targets that would change nothing are not offered.
    if (drop?.kind === 'place') {
      if (placeBlock(rows, { blockId }, drop.target) === rows) return null;
    }
    return drop;
  };

  const nameOf = (key: string) => byKey.get(key)?.label ?? 'Item';
  const names = () => blockNames(editor.content!);

  const describe = (drop: TreeDrop): string => {
    if (drop.kind === 'row') return `Linha na posição ${drop.to + 1}.`;
    const { target } = drop;
    const rows = editor.content!.rows;
    if (target.kind === 'gap') {
      return target.index >= rows.length
        ? 'Nova linha única no fim da home.'
        : `Nova linha única acima da linha ${target.index + 1}.`;
    }
    if (target.kind === 'slot') {
      const n = rows.findIndex((r) => r.id === target.rowId) + 1;
      return `Encaixe vazio da linha ${n}, ${target.side === 0 ? 'à esquerda' : 'à direita'}.`;
    }
    const other = names().get(target.blockId) ?? 'bloco';
    const row = rows.find((r) =>
      r.blocks.some((b) => b?.id === target.blockId)
    );
    return row?.kind === 'pair'
      ? `Trocar de lugar com ${other}.`
      : `Criar dupla com ${other}.`;
  };

  const sortable = useSortableList<TreeDrop>({
    resolve,
    labelOf: nameOf,
    hintOf: (drop) => drop.hint,
    onStart: (key) =>
      editor.announce(
        `Arrastando ${nameOf(key)}. Mova o ponteiro até o destino; Esc cancela.`
      ),
    onTarget: (drop) => {
      if (drop) editor.announce(describe(drop));
    },
    onDrop: (key, drop) => {
      const node = byKey.get(key);
      if (!node) return;
      if (drop.kind === 'row' && node.rowId) {
        editor.moveRow(node.rowId, drop.to);
        onDropped(key);
      } else if (drop.kind === 'place' && node.blockId) {
        if (editor.placeBlock(node.blockId, drop.target)) onDropped(key);
      }
    },
    onCancel: (_key, reason) =>
      editor.announce(
        reason === 'nowhere'
          ? 'Arrasto cancelado: sem destino. Nada mudou.'
          : 'Arrasto cancelado. Nada mudou.'
      ),
    ghostClass: shared.portalEditorDragGhost,
    ghostNameClass: shared.portalEditorDragGhostName,
    ghostHintClass: shared.portalEditorDragGhostHint,
  });

  return sortable;
};
