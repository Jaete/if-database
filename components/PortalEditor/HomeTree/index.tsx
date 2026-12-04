'use client';

import { useRef } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import ContextMenu from '../../ContextMenu';
import {
  AlertIcon,
  ChevronDownIcon,
  DotsVerticalIcon,
  GripIcon,
  ListIcon,
  LockIcon,
  MenuIcon,
  PlusIcon,
  ScrollIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import HomeTreeHandles from './handles';
import { useHomeTree, type ITreeNode, type TreeGroup } from './useHomeTree';

interface IProps {
  editor: PortalEditorApi;
  /** Lateral column (desktop) or the content of the bottom sheet (mobile). */
  variant: 'side' | 'sheet';
  onAdd: (target?: { rowId: string; side: 0 | 1 }) => void;
  onMove: (blockId: string) => void;
}

const GROUP_TITLES: Record<TreeGroup, string> = {
  top: 'Topo da página',
  home: 'Núcleo',
  end: 'Fixo no fim',
  meta: '',
};

const FIXED_ICONS = {
  topo: <ListIcon />,
  menu: <MenuIcon />,
  dialogos: <ScrollIcon />,
  rodape: <ListIcon />,
} as const;

/**
 * The structure of the portal as a flat tree: fixed screens, the blocks of the
 * home (a pair is an expandable node with two children) and the last screens.
 * Roving focus; arrows walk, → / ← open and close a pair, Alt+↑/↓ move,
 * Del removes, Shift+F10 opens the menu. Every movable node has a grip
 * (`data-drag-handle`) for dragging with the pointer.
 */
const HomeTree = ({ editor, variant, onAdd, onMove }: IProps) => {
  const handles = useCssHandles(HomeTreeHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const treeRef = useRef<HTMLDivElement>(null);
  const tree = useHomeTree(editor, { onAdd, onMove }, treeRef);
  const { nodes } = tree;

  const iconOf = (node: ITreeNode) => {
    if (node.icon) return node.icon;
    const id = node.screen as keyof typeof FIXED_ICONS;
    return FIXED_ICONS[id] ?? null;
  };

  const renderNode = (node: ITreeNode) => {
    const selected =
      node.kind !== 'row' &&
      node.kind !== 'slot' &&
      node.screen === editor.screen;
    const movable = node.kind === 'block' || node.kind === 'row';
    const hasMenu = node.kind !== 'screen';
    const mark = tree.drag.target?.mark;
    const sourceRowId = tree.drag.dragKey?.startsWith('row:')
      ? tree.drag.dragKey.slice(4)
      : null;
    const dragging =
      node.key === tree.drag.dragKey ||
      (sourceRowId !== null && node.rowId === sourceRowId);
    const dropMode = mark?.nodeKey === node.key ? mark.mode : null;
    const classes = [
      handles.portalEditorTreeItem,
      node.level === 2
        ? applyModifiers(handles.portalEditorTreeItem, 'child')
        : '',
      node.kind === 'slot'
        ? applyModifiers(handles.portalEditorTreeItem, 'slot')
        : '',
      node.kind === 'row'
        ? applyModifiers(handles.portalEditorTreeItem, 'row')
        : '',
      selected ? applyModifiers(handles.portalEditorTreeItem, 'selected') : '',
      dragging ? applyModifiers(handles.portalEditorTreeItem, 'dragging') : '',
      dropMode
        ? applyModifiers(handles.portalEditorTreeItem, `drop-${dropMode}`)
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <div
        key={node.key}
        role="treeitem"
        className={classes}
        data-node={node.key}
        aria-level={node.level}
        aria-posinset={node.position}
        aria-setsize={node.setSize}
        aria-selected={
          node.kind === 'row' || node.kind === 'slot' ? undefined : selected
        }
        aria-expanded={node.kind === 'row' ? node.expanded : undefined}
        aria-label={[
          node.label,
          node.sub ?? '',
          node.locked ? 'fixo' : '',
          node.errors > 0
            ? `${node.errors} ${node.errors === 1 ? 'erro' : 'erros'}`
            : '',
        ]
          .filter(Boolean)
          .join(', ')}
        aria-keyshortcuts={
          movable ? 'Alt+ArrowUp Alt+ArrowDown Delete' : undefined
        }
        tabIndex={node.key === tree.tabKey ? 0 : -1}
        onFocus={(event) => {
          if (event.target === event.currentTarget) tree.onFocusNode(node.key);
        }}
        onClick={() => tree.activate(node)}
        onKeyDown={(event) => tree.onKeyDown(event, node)}
        onContextMenu={(event) => {
          if (!hasMenu) return;
          event.preventDefault();
          tree.openMenuAt(node, event.clientX, event.clientY);
        }}
      >
        <span
          className={handles.portalEditorTreeGrip}
          data-drag-handle={movable ? node.key : undefined}
          aria-hidden="true"
        >
          {movable && <GripIcon />}
        </span>
        {node.kind === 'row' ? (
          <ChevronDownIcon
            className={`${handles.portalEditorTreeToggle}${
              node.expanded
                ? ''
                : ` ${applyModifiers(handles.portalEditorTreeToggle, 'closed')}`
            }`}
          />
        ) : null}
        <span className={handles.portalEditorTreeIcon} aria-hidden="true">
          {iconOf(node)}
        </span>
        <span className={handles.portalEditorTreeName}>
          {node.label}
          {node.sub && (
            <span
              className={`${handles.portalEditorTreeSub}${
                node.auto
                  ? ` ${applyModifiers(handles.portalEditorTreeSub, 'auto')}`
                  : ''
              }`}
            >
              {node.sub}
            </span>
          )}
        </span>
        {node.errors > 0 && (
          <span className={handles.portalEditorTreeBadge} aria-hidden="true">
            <AlertIcon />
            {node.errors}
          </span>
        )}
        {node.locked && <LockIcon className={handles.portalEditorTreeLock} />}
        {hasMenu && (
          <button
            type="button"
            className={handles.portalEditorTreeMenu}
            tabIndex={-1}
            aria-hidden="true"
            onClick={(event) => {
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              tree.openMenuAt(node, rect.right, rect.bottom);
            }}
          >
            <DotsVerticalIcon />
          </button>
        )}
      </div>
    );
  };

  const groups: TreeGroup[] = ['top', 'home', 'end', 'meta'];

  return (
    <nav aria-label="Estrutura do portal" data-variant={variant}>
      {/* Buttons live outside the tree: a tree only owns its items. */}
      <div
        className={`${handles.portalEditorTreeGroupTitle} ${handles.portalEditorTreeBar}`}
      >
        <button
          type="button"
          className={handles.portalEditorTreeGroupLink}
          aria-current={editor.screen === 'organizar' ? 'page' : undefined}
          onClick={() => editor.selectScreen('organizar')}
        >
          Núcleo · {tree.blockCount}{' '}
          {tree.blockCount === 1 ? 'bloco' : 'blocos'}
        </button>
        <button
          type="button"
          className={handles.portalEditorTreeGroupAdd}
          aria-label="Adicionar bloco ou dupla"
          aria-haspopup="dialog"
          onClick={() => onAdd()}
        >
          <PlusIcon />
        </button>
      </div>
      <div
        ref={treeRef}
        role="tree"
        aria-label="Seções e blocos"
        aria-describedby={`portal-tree-hint-${variant}`}
        className={handles.portalEditorTree}
        onPointerDown={tree.drag.onPointerDown}
      >
        {groups.map((group) => {
          const items = nodes.filter((node) => node.group === group);
          if (items.length === 0) return null;
          return (
            <div
              key={group}
              role="group"
              aria-label={GROUP_TITLES[group] || 'Outras telas'}
              className={handles.portalEditorTreeGroup}
            >
              {group === 'meta' ? (
                <div
                  className={handles.portalEditorTreeDivider}
                  role="presentation"
                />
              ) : (
                <div
                  className={handles.portalEditorTreeGroupTitle}
                  role="presentation"
                >
                  <span>{GROUP_TITLES[group]}</span>
                </div>
              )}
              {items.map(renderNode)}
            </div>
          );
        })}
      </div>
      <p
        id={`portal-tree-hint-${variant}`}
        className={shared.portalEditorSrOnly}
      >
        Use as setas para andar, Enter para ir até a seção, Alt e setas para
        mover, Delete para remover e Shift F10 para o menu.
      </p>
      {tree.menu && (
        <ContextMenu
          items={tree.menu.items}
          position={tree.menu.position}
          onClose={tree.closeMenu}
        />
      )}
    </nav>
  );
};

export default HomeTree;
