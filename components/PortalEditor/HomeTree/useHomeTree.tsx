'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
  type ReactNode,
} from 'react';
import type { IContextMenuItem } from '../../ContextMenu';
import type { PortalEditorApi, PortalScreenId } from '../usePortalEditor';
import {
  PORTAL_SECTIONS,
  blockNames,
  blockScreen,
  listBlocks,
} from '../sections';
import { BLOCK_ICONS, blockHeading } from '../blockMeta';
import { originOf } from '../feedSource';
import { useTreeDrag } from './useTreeDrag';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  HistoryIcon,
  MoveIcon,
  PlusIcon,
  RowPairIcon,
  RowSingleIcon,
  SwapIcon,
  TrashIcon,
  UsersIcon,
} from '../../Icons';

export type TreeGroup = 'top' | 'home' | 'end' | 'meta';

export interface ITreeNode {
  /** Unique, stable: `screen:topo`, `row:linha-x`, `block:noticias`, `slot:linha-x:1`. */
  key: string;
  group: TreeGroup;
  kind: 'screen' | 'row' | 'block' | 'slot';
  level: 1 | 2;
  label: string;
  /** Second line: where a block's items come from. */
  sub?: string;
  /** The block follows the forum. */
  auto?: boolean;
  icon: ReactNode;
  screen?: PortalScreenId;
  rowId?: string;
  blockId?: string;
  side?: 0 | 1;
  locked?: boolean;
  /** Row nodes only. */
  expanded?: boolean;
  errors: number;
  /** For `aria-posinset` among its siblings. */
  position: number;
  setSize: number;
}

export interface IHomeTreeCallbacks {
  /** Opens the picker (type + position); `target` fixes the position. */
  onAdd: (target?: { rowId: string; side: 0 | 1 }) => void;
  /** Opens "Mover para…" for a block. */
  onMove: (blockId: string) => void;
}

/** The nodes of the tree, in reading order. */
function buildNodes(
  editor: PortalEditorApi,
  collapsed: ReadonlySet<string>
): ITreeNode[] {
  const content = editor.content!;
  const names = blockNames(content);
  const nodes: ITreeNode[] = [];
  const push = (
    node: Omit<ITreeNode, 'errors' | 'position' | 'setSize'> &
      Partial<Pick<ITreeNode, 'errors' | 'position' | 'setSize'>>
  ) => nodes.push({ errors: 0, position: 1, setSize: 1, ...node });

  const fixed = (
    id: 'topo' | 'menu' | 'dialogos' | 'rodape',
    group: TreeGroup
  ) => {
    const section = PORTAL_SECTIONS.find((s) => s.id === id)!;
    push({
      key: `screen:${id}`,
      group,
      kind: 'screen',
      level: 1,
      label: section.name,
      icon: null,
      screen: id,
      locked: true,
      errors: editor.errorsBySection.get(id) ?? 0,
    });
  };
  fixed('topo', 'top');
  fixed('menu', 'top');

  const rowTotal = content.rows.length;
  content.rows.forEach((row, rowIndex) => {
    const blocks = row.blocks;
    const blockNode = (
      block: NonNullable<(typeof blocks)[number]>,
      level: 1 | 2,
      side: 0 | 1,
      position: number,
      setSize: number
    ) => {
      const origin = originOf(block, row.kind === 'pair');
      return push({
        key: `block:${block.id}`,
        group: 'home',
        kind: 'block',
        level,
        label: blockHeading(block).trim() || names.get(block.id) || block.id,
        icon: BLOCK_ICONS[block.type],
        sub: origin?.summary,
        auto: origin?.mode === 'auto',
        screen: blockScreen(block.id),
        rowId: row.id,
        blockId: block.id,
        side,
        errors: editor.errorsBySection.get(blockScreen(block.id)) ?? 0,
        position,
        setSize,
      });
    };
    if (row.kind === 'single') {
      const block = blocks[0];
      if (block) blockNode(block, 1, 0, rowIndex + 1, rowTotal);
      return;
    }
    const open = !collapsed.has(row.id);
    push({
      key: `row:${row.id}`,
      group: 'home',
      kind: 'row',
      level: 1,
      label: 'Dupla',
      icon: <RowPairIcon />,
      rowId: row.id,
      expanded: open,
      position: rowIndex + 1,
      setSize: rowTotal,
    });
    if (!open) return;
    blocks.forEach((block, side) => {
      if (block) blockNode(block, 2, side as 0 | 1, side + 1, 2);
      else {
        push({
          key: `slot:${row.id}:${side}`,
          group: 'home',
          kind: 'slot',
          level: 2,
          label: `Encaixe vazio (${side === 0 ? 'esquerda' : 'direita'})`,
          icon: <PlusIcon />,
          rowId: row.id,
          side: side as 0 | 1,
          position: side + 1,
          setSize: 2,
        });
      }
    });
  });

  fixed('rodape', 'end');
  fixed('dialogos', 'end');
  push({
    key: 'screen:historico',
    group: 'meta',
    kind: 'screen',
    level: 1,
    label: 'Histórico',
    icon: <HistoryIcon />,
    screen: 'historico',
  });
  if (editor.isOwner) {
    push({
      key: 'screen:editores',
      group: 'meta',
      kind: 'screen',
      level: 1,
      label: 'Editores',
      icon: <UsersIcon />,
      screen: 'editores',
    });
  }
  return nodes;
}

/** State, keyboard and menus of the tree (the markup stays in the component). */
export const useHomeTree = (
  editor: PortalEditorApi,
  callbacks: IHomeTreeCallbacks,
  treeRef: RefObject<HTMLDivElement | null>
) => {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    items: IContextMenuItem[];
    position: { x: number; y: number };
    key: string;
  } | null>(null);
  const pendingFocus = useRef<string | null>(null);

  const nodes = buildNodes(editor, collapsed);
  const keys = new Set(nodes.map((node) => node.key));
  const selectedKey =
    nodes.find((node) => node.screen && node.screen === editor.screen)?.key ??
    nodes[0].key;
  // Roving tabindex: the node last focused, else the selected one.
  const tabKey = focusKey && keys.has(focusKey) ? focusKey : selectedKey;

  const focusNode = (key: string) => {
    treeRef.current
      ?.querySelector<HTMLElement>(`[data-node="${key}"]`)
      ?.focus();
  };

  // A node that moved (or a row that opened) takes the focus after rendering.
  useEffect(() => {
    if (pendingFocus.current) {
      focusNode(pendingFocus.current);
      pendingFocus.current = null;
    }
  });

  const setOpen = (rowId: string, open: boolean) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (open) next.delete(rowId);
      else next.add(rowId);
      return next;
    });

  const activate = (node: ITreeNode) => {
    if (node.kind === 'row' && node.rowId) {
      setOpen(node.rowId, !node.expanded);
    } else if (node.kind === 'slot' && node.rowId) {
      callbacks.onAdd({ rowId: node.rowId, side: node.side ?? 1 });
    } else if (node.screen) {
      editor.selectScreen(node.screen);
    }
  };

  const itemsFor = (node: ITreeNode): IContextMenuItem[] => {
    const content = editor.content!;
    const row = content.rows.find((r) => r.id === node.rowId);
    const filled = row ? row.blocks.filter((b) => b !== null).length : 0;
    const items: IContextMenuItem[] = [];
    if (node.kind === 'block' && node.blockId) {
      const blockId = node.blockId;
      items.push({
        label: 'Mover para…',
        icon: <MoveIcon />,
        onClick: () => callbacks.onMove(blockId),
      });
      if (row?.kind === 'single') {
        items.push({
          label: 'Transformar em dupla',
          icon: <RowPairIcon />,
          onClick: () => editor.setRowKind(row.id, 'pair'),
        });
      } else if (row && filled === 1) {
        items.push({
          label: 'Transformar em única',
          icon: <RowSingleIcon />,
          onClick: () => editor.setRowKind(row.id, 'single'),
        });
      }
      items.push({
        label: 'Remover',
        icon: <TrashIcon />,
        onClick: () => editor.requestRemoveBlock(blockId),
      });
    } else if ((node.kind === 'row' || node.kind === 'slot') && row) {
      const index = content.rows.indexOf(row);
      if (filled <= 1) {
        items.push({
          label: 'Transformar em única',
          icon: <RowSingleIcon />,
          onClick: () => editor.setRowKind(row.id, 'single'),
        });
      }
      if (filled === 2) {
        items.push({
          label: 'Separar em duas linhas',
          icon: <RowSingleIcon />,
          onClick: () => editor.splitRow(row.id),
        });
        items.push({
          label: 'Trocar lados',
          icon: <SwapIcon />,
          onClick: () => editor.swapSides(row.id),
        });
      }
      items.push({
        label: 'Subir linha',
        icon: <ArrowUpIcon />,
        disabled: index === 0,
        onClick: () => editor.moveRow(row.id, index - 1),
      });
      items.push({
        label: 'Descer linha',
        icon: <ArrowDownIcon />,
        disabled: index === content.rows.length - 1,
        onClick: () => editor.moveRow(row.id, index + 1),
      });
      items.push({
        label: 'Remover linha',
        icon: <TrashIcon />,
        onClick: () => editor.requestRemoveRow(row.id),
      });
    }
    return items;
  };

  const openMenuAt = (node: ITreeNode, x: number, y: number) => {
    const items = itemsFor(node);
    if (items.length === 0) return;
    setMenu({ items, position: { x, y }, key: node.key });
  };

  const closeMenu = () => {
    const key = menu?.key;
    setMenu(null);
    if (key) requestAnimationFrame(() => focusNode(key));
  };

  /** True when the node went away at once (not waiting for a confirmation). */
  const removeNode = (node: ITreeNode): boolean => {
    if (node.kind === 'block' && node.blockId) {
      return editor.requestRemoveBlock(node.blockId);
    }
    if (node.kind === 'row' && node.rowId) {
      return editor.requestRemoveRow(node.rowId);
    }
    // An empty slot does nothing: removing it would take its neighbour along.
    return false;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, node: ITreeNode) => {
    // Keys typed inside the item's own buttons keep their meaning.
    if (event.target !== event.currentTarget) return;
    const at = nodes.findIndex((n) => n.key === node.key);
    const go = (index: number) => {
      event.preventDefault();
      const target = nodes[Math.max(0, Math.min(nodes.length - 1, index))];
      focusNode(target.key);
    };
    const rect = event.currentTarget.getBoundingClientRect();

    if (event.shiftKey && event.key === 'F10') {
      event.preventDefault();
      openMenuAt(node, rect.right - 8, rect.top + rect.height);
      return;
    }
    if (event.key === 'ContextMenu') {
      event.preventDefault();
      openMenuAt(node, rect.right - 8, rect.top + rect.height);
      return;
    }
    if (
      event.altKey &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      const delta = event.key === 'ArrowUp' ? -1 : 1;
      if (node.kind === 'block' && node.blockId) {
        if (editor.nudgeBlock(node.blockId, delta)) {
          pendingFocus.current = node.key;
        }
      } else if (node.kind === 'row' && node.rowId) {
        const index = editor.content!.rows.findIndex(
          (r) => r.id === node.rowId
        );
        if (editor.moveRow(node.rowId, index + delta)) {
          pendingFocus.current = node.key;
        }
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        return go(at + 1);
      case 'ArrowUp':
        return go(at - 1);
      case 'Home':
        return go(0);
      case 'End':
        return go(nodes.length - 1);
      case 'ArrowRight':
        if (node.kind === 'row' && node.rowId) {
          event.preventDefault();
          if (!node.expanded) setOpen(node.rowId, true);
          else go(at + 1);
        }
        return;
      case 'ArrowLeft':
        if (node.kind === 'row' && node.rowId && node.expanded) {
          event.preventDefault();
          setOpen(node.rowId, false);
        } else if (node.level === 2) {
          // Back to the pair that holds it.
          event.preventDefault();
          focusNode(`row:${node.rowId}`);
        }
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        activate(node);
        return;
      case 'Delete': {
        if (node.kind !== 'block' && node.kind !== 'row') return;
        event.preventDefault();
        // Focus lands on the next node (or the previous, at the end).
        const neighbour = nodes[at + 1] ?? nodes[at - 1];
        if (removeNode(node) && neighbour) {
          pendingFocus.current = neighbour.key;
        }
        return;
      }
    }
  };

  const drag = useTreeDrag(editor, treeRef, nodes, (key) => {
    pendingFocus.current = key;
  });

  return {
    nodes,
    drag,
    tabKey,
    menu,
    closeMenu,
    openMenuAt,
    activate,
    onKeyDown,
    onFocusNode: setFocusKey,
    toggleRow: setOpen,
    blockCount: listBlocks(editor.content!).length,
    selectedKey,
  };
};
