'use client';

import { useState, type KeyboardEvent } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { listLimits } from '@/lib/formSchema/eval';
import type { FormValue } from '@/lib/formSchema/types';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockNames, portalAnchorSuggestions } from '../sections';
import { blockById, locate } from '../rows';
import { blockHeading, itemCards } from '../blockMeta';
import { removeItem } from '../listOps';
import { portalFieldId } from '../paths';
import { PORTAL_BLOCK_SCHEMAS, itemSchemaOf, itemsSchemaOf } from '../schemas';
import ConfirmModal from '../../ConfirmModal';
import SchemaForm from '../../SchemaForm';
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  TrashIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import ItemDrawerHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

/**
 * The drawer: the form of ONE item of a list block (a quest, a news piece, a
 * step...), drawn from the item schema, with breadcrumbs and previous/next
 * between items. The fields of the block itself stay in its card. It is not
 * modal: the center stays reachable, and closing it saves the draft.
 */
const ItemDrawer = ({ editor }: IProps) => {
  const handles = useCssHandles(ItemDrawerHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const [removing, setRemoving] = useState(false);
  const { drawer } = editor;

  if (!drawer || !editor.content) return null;
  const content = editor.content;
  const block = blockById(content.rows, drawer.blockId);
  const at = locate(content.rows, drawer.blockId);
  if (!block || !at) return null;

  const cards = itemCards(block);
  const index = cards.findIndex((card) => card.id === drawer.itemId);
  const card = index >= 0 ? cards[index] : null;
  const itemSchema = itemSchemaOf(block.type);
  if (!card || !itemSchema || block.type === 'map' || block.type === 'online') {
    return null;
  }
  const blockSchema = PORTAL_BLOCK_SCHEMAS[block.type];
  const itemsPath = `rows.${at.row}.blocks.${at.side}.items`;
  const { min } = listLimits(itemsSchemaOf(block.type)!);
  const blockName =
    blockHeading(block).trim() || blockNames(content).get(block.id)!;
  const row = content.rows[at.row];
  const rowName = row.kind === 'pair' ? 'Dupla' : `Linha ${at.row + 1}`;
  const title = card.title.trim() || 'Sem título';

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
          <span>{blockName}</span>
          <span aria-hidden="true">/</span>
          <b
            id="portal-drawer-title"
            tabIndex={-1}
            className={handles.portalEditorDrawerTitle}
          >
            {title}
          </b>
        </nav>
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
        <button
          type="button"
          className={button}
          aria-label="Fechar edição"
          onClick={editor.closeDrawer}
        >
          <CloseIcon />
        </button>
      </header>
      <div key={drawer.itemId} className={handles.portalEditorDrawerBody}>
        <SchemaForm
          schema={itemSchema}
          root={blockSchema}
          data={block.items[index] as unknown as FormValue}
          path={`${itemsPath}.${index}`}
          scope={block.id}
          stash={editor.formStash}
          onEdit={editor.edit}
          errorOf={editor.errorOf}
          idOf={portalFieldId}
          announce={editor.announce}
          suggestions={portalAnchorSuggestions(content)}
          layout="drawer"
        />
      </div>
      <footer className={handles.portalEditorDrawerFoot}>
        <button
          type="button"
          className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'danger')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
          disabled={cards.length <= min}
          title={
            cards.length <= min
              ? `O bloco precisa de pelo menos ${min} item.`
              : undefined
          }
          onClick={() => setRemoving(true)}
        >
          <TrashIcon />
          Remover item
        </button>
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
      {removing && (
        <ConfirmModal
          isOpen
          onClose={() => setRemoving(false)}
          onConfirm={() => {
            setRemoving(false);
            editor.changeListAt(itemsPath, (list) => removeItem(list, index));
            editor.announce(`${title} removido.`);
            editor.closeDrawer();
          }}
          title={`Remover “${title}”?`}
          message="O item sai do bloco. Não dá para desfazer."
          confirmLabel="Remover item"
        />
      )}
    </section>
  );
};

export default ItemDrawer;
