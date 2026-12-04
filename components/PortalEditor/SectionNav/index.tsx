'use client';

import { useState, type KeyboardEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import {
  PORTAL_SECTIONS,
  blockNames,
  blockScreen,
  listBlocks,
  type PortalScreenId,
} from '../sections';
import { countLinksTo } from '../rows';
import BlockAdder from '../BlockAdder';
import ConfirmModal from '../../ConfirmModal';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  HistoryIcon,
  ListIcon,
  TrashIcon,
  UsersIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import SectionNavHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  /** Índice lateral (desktop) ou o conteúdo da folha (celular). */
  variant: 'side' | 'sheet';
}

/** What the confirmation of "Remover" says: items lost and links left broken. */
function removalMessage(
  editor: PortalEditorApi,
  blockId: string,
  name = 'Este bloco'
) {
  const content = editor.content!;
  const block = listBlocks(content).find((b) => b.block.id === blockId)?.block;
  const items =
    block && 'items' in block ? (block.items as unknown[]).length : 0;
  const links = countLinksTo(content, blockId);
  const lost =
    items > 0 ? ` e ${items === 1 ? 'o 1 item' : `os ${items} itens`}` : '';
  const broken =
    links > 0
      ? ` ${links === 1 ? '1 link aponta' : `${links} links apontam`} para ele e ${links === 1 ? 'ficará' : 'ficarão'} sem destino: será preciso corrigir antes de salvar.`
      : '';
  return `${name}${lost} saem da home. Dá para desfazer logo depois.${broken}`;
}

/** Índice das seções: grupos, contagem, ponto "diferente do publicado" e erros. */
const SectionNav = ({ editor, variant }: IProps) => {
  const handles = useCssHandles(SectionNavHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;
  const [removing, setRemoving] = useState<string | null>(null);
  const names = blockNames(content);
  const blocks = listBlocks(content);

  // Setas sobem e descem pelo índice; Tab continua passando por todos.
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('button')
    );
    const index = links.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    links[(next + links.length) % links.length].focus();
  };

  const link = (
    id: PortalScreenId,
    name: string,
    options: {
      order?: number;
      /** Short text in the first column (instead of an icon). */
      text?: string;
      icon?: React.ReactNode;
      count?: number;
      changed?: boolean;
      errors?: number;
    } = {}
  ) => (
    <button
      key={id}
      type="button"
      className={handles.portalEditorNavLink}
      aria-current={editor.screen === id ? 'page' : undefined}
      onClick={() => editor.selectScreen(id)}
    >
      <span className={handles.portalEditorNavOrder}>
        {options.icon ?? options.text ?? options.order ?? ''}
      </span>
      <span className={handles.portalEditorNavName}>{name}</span>
      <span className={handles.portalEditorNavMeta}>
        {options.changed && (
          <>
            <span className={handles.portalEditorNavDot} aria-hidden="true" />
            <span className={shared.portalEditorSrOnly}>alterada</span>
          </>
        )}
        {options.errors ? (
          <span className={handles.portalEditorNavBadge}>
            <AlertIcon />
            {options.errors}
            <span className={shared.portalEditorSrOnly}>
              {options.errors === 1 ? ' erro' : ' erros'}
            </span>
          </span>
        ) : (
          options.count !== undefined && (
            <span className={handles.portalEditorNavCount}>
              {options.count}
            </span>
          )
        )}
      </span>
    </button>
  );

  const fixedGroup = (title: string, ids: readonly string[]) => (
    <div className={handles.portalEditorNavGroup}>
      <p className={handles.portalEditorNavGroupTitle}>
        <span>{title}</span>
      </p>
      {PORTAL_SECTIONS.filter((s) => ids.includes(s.id)).map((section) =>
        link(section.id, section.name, {
          count: section.count?.(content),
          changed: editor.changedFromPublished.has(section.id),
          errors: editor.errorsBySection.get(section.id),
        })
      )}
    </div>
  );

  return (
    <nav
      className={handles.portalEditorNav}
      aria-label="Seções do portal"
      data-variant={variant}
      onKeyDown={handleKeyDown}
    >
      {fixedGroup('Fixos no topo', ['topo', 'menu', 'dialogos'])}
      <div className={handles.portalEditorNavGroup}>
        <p className={handles.portalEditorNavGroupTitle}>
          <span>Home</span>
          <span>linha</span>
        </p>
        {link('organizar', 'Organizar a home', {
          icon: <ListIcon />,
          changed: editor.orderChangedFromPublished,
          errors: editor.errorsBySection.get('organizar'),
        })}
        {blocks.map(({ block, row, side }) => {
          const id = blockScreen(block.id);
          const name = names.get(block.id) ?? block.id;
          const pair = content.rows[row].kind === 'pair';
          return (
            <div key={block.id} className={handles.portalEditorNavBlock}>
              {link(id, name, {
                text: `${row + 1}${pair ? (side === 0 ? 'a' : 'b') : ''}`,
                changed: editor.changedFromPublished.has(id),
                errors: editor.errorsBySection.get(id),
              })}
              <span className={handles.portalEditorNavTools}>
                <button
                  type="button"
                  className={handles.portalEditorNavTool}
                  aria-label={`Subir ${name}`}
                  onClick={() => editor.nudgeBlock(block.id, -1)}
                >
                  <ArrowUpIcon />
                </button>
                <button
                  type="button"
                  className={handles.portalEditorNavTool}
                  aria-label={`Descer ${name}`}
                  onClick={() => editor.nudgeBlock(block.id, 1)}
                >
                  <ArrowDownIcon />
                </button>
                <button
                  type="button"
                  className={handles.portalEditorNavTool}
                  aria-label={`Remover ${name}`}
                  onClick={() => setRemoving(block.id)}
                >
                  <TrashIcon />
                </button>
              </span>
            </div>
          );
        })}
        <BlockAdder
          id={`portal-nav-add-${variant}`}
          onAdd={(type) => {
            const id = editor.addBlock(type);
            if (id) editor.selectScreen(blockScreen(id));
          }}
        />
      </div>
      {fixedGroup('Fixos no fim', ['rodape'])}
      <div className={handles.portalEditorNavDivider} aria-hidden="true" />
      {link('historico', 'Histórico', {
        icon: <HistoryIcon />,
        count:
          editor.history.status === 'ready'
            ? editor.history.items.length
            : undefined,
      })}
      {editor.isOwner &&
        link('editores', 'Editores', {
          icon: <UsersIcon />,
          count:
            editor.editors.status === 'ready'
              ? editor.editors.owners.length + editor.editors.editors.length
              : undefined,
        })}
      <p className={handles.portalEditorNavLegend}>
        <span className={handles.portalEditorNavDot} aria-hidden="true" />{' '}
        diferente do publicado
      </p>
      {removing !== null && (
        <ConfirmModal
          isOpen
          onClose={() => setRemoving(null)}
          onConfirm={() => editor.removeBlock(removing)}
          title={`Remover ${names.get(removing) ?? 'bloco'}?`}
          message={removalMessage(editor, removing, names.get(removing))}
          confirmLabel="Remover bloco"
        />
      )}
    </nav>
  );
};

export default SectionNav;
