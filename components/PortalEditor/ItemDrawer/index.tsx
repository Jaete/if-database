'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockNames } from '../sections';
import { blockById, locate } from '../rows';
import { blockHeading, itemCards } from '../blockMeta';
import BlockFields from '../BlockFields';
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import ItemDrawerHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

/**
 * The drawer: hosts the form of a block (or of one of its items, opened and
 * scrolled into view) with breadcrumbs and previous/next between items. It is
 * not modal: the center stays reachable, and closing it saves the draft.
 */
const ItemDrawer = ({ editor }: IProps) => {
  const handles = useCssHandles(ItemDrawerHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { drawer } = editor;
  const itemId = drawer?.itemId ?? null;

  // The item of the drawer comes into view when it changes.
  useEffect(() => {
    if (!itemId) return;
    const body = bodyRef.current;
    const toggle = body?.querySelector<HTMLElement>(
      `[data-toggle="${itemId}"]`
    );
    if (!body || !toggle) return;
    // Scrolls the drawer's own body; scrollIntoView would move the page too.
    body.scrollTop +=
      toggle.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }, [itemId]);

  if (!drawer || !editor.content) return null;
  const content = editor.content;
  const block = blockById(content.rows, drawer.blockId);
  const at = locate(content.rows, drawer.blockId);
  if (!block || !at) return null;

  const cards = itemCards(block);
  const index = cards.findIndex((card) => card.id === itemId);
  const card = index >= 0 ? cards[index] : null;
  const blockName =
    blockHeading(block).trim() || blockNames(content).get(block.id)!;
  const row = content.rows[at.row];
  const rowName = row.kind === 'pair' ? 'Dupla' : `Linha ${at.row + 1}`;
  const title = card ? card.title.trim() || 'Sem título' : blockName;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // A dialog opened from inside the drawer handles its own Esc.
    if (!event.currentTarget.contains(event.target as Node)) return;
    event.preventDefault();
    editor.closeDrawer();
  };

  const button = `${handles.portalEditorDrawerButton}`;

  return (
    <section
      className={handles.portalEditorDrawer}
      role="region"
      aria-label={`Edição: ${title}`}
      onKeyDown={onKeyDown}
    >
      <header className={handles.portalEditorDrawerHead}>
        <button
          type="button"
          className={`${button} ${handles.portalEditorDrawerBack}`}
          aria-label="Voltar"
          onClick={editor.closeDrawer}
        >
          <ArrowLeftIcon />
        </button>
        <nav
          aria-label="Onde você está"
          className={handles.portalEditorDrawerCrumbs}
        >
          <span>{rowName}</span>
          <span aria-hidden="true">/</span>
          {card ? (
            <>
              <span>{blockName}</span>
              <span aria-hidden="true">/</span>
            </>
          ) : null}
          <b
            id="portal-drawer-title"
            tabIndex={-1}
            className={handles.portalEditorDrawerTitle}
          >
            {title}
          </b>
        </nav>
        {card && (
          <div className={handles.portalEditorDrawerStep}>
            <button
              type="button"
              className={button}
              aria-label="Item anterior"
              disabled={index <= 0}
              onClick={() => editor.stepDrawer(-1)}
            >
              <ChevronLeftIcon />
            </button>
            <span aria-live="polite">
              {index + 1} de {cards.length}
            </span>
            <button
              type="button"
              className={button}
              aria-label="Próximo item"
              disabled={index >= cards.length - 1}
              onClick={() => editor.stepDrawer(1)}
            >
              <ChevronRightIcon />
            </button>
          </div>
        )}
        <button
          type="button"
          className={button}
          aria-label="Fechar edição"
          onClick={editor.closeDrawer}
        >
          <CloseIcon />
        </button>
      </header>
      <div ref={bodyRef} className={handles.portalEditorDrawerBody}>
        <BlockFields editor={editor} blockId={block.id} />
      </div>
      <footer className={handles.portalEditorDrawerFoot}>
        <span className={handles.portalEditorDrawerHint}>
          Entra no rascunho ao digitar; ao concluir, salva.
        </span>
        <button
          type="button"
          className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
          onClick={editor.closeDrawer}
        >
          Concluir
        </button>
      </footer>
    </section>
  );
};

export default ItemDrawer;
