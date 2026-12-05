'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { IPortalBlock } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { listLimits } from '@/lib/formSchema/eval';
import type { IFormSchema } from '@/lib/formSchema/types';
import type { PortalEditorApi } from '../usePortalEditor';
import { PORTAL_BLOCK_DEFS } from '../sections';
import { moveItem, newItemId } from '../listOps';
import { ITEM_ID_PREFIX, homeCountOf, itemCards } from '../blockMeta';
import { AlertIcon, GripIcon, PencilIcon, PlusIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import { useCardDrag } from './useCardDrag';
import ItemCardsHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  /** A list block (never the map nor the online block). */
  block: Exclude<IPortalBlock, { type: 'map' | 'online' }>;
  /** Path of the block: `rows.N.blocks.M`. */
  base: string;
  /** The schema of the `items` array: title, limits and nouns. */
  schema: IFormSchema;
}

/**
 * The items of a list block as compact cards: drag (or Alt+↑/↓) to reorder,
 * the line between what the home shows and what only shows in "Ver todas",
 * the count against the limits. Clicking a card opens it in the drawer.
 */
const ItemCards = ({ editor, block, base, schema }: IProps) => {
  const handles = useCssHandles(ItemCardsHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const listRef = useRef<HTMLOListElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const listPath = `${base}.items`;
  const cards = itemCards(block);
  const drag = useCardDrag(editor, listRef, cards, listPath);
  const { min, max } = listLimits(schema);
  const noun = schema['ui:options']?.noun;
  const homeCount = homeCountOf(block.type);
  const drawerItem =
    editor.drawer?.blockId === block.id ? editor.drawer.itemId : null;
  const listError = editor.errorOf(listPath);

  // After a reorder the card keeps the focus where it landed.
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus();
  });

  const addItem = () => {
    if (cards.length >= max) return;
    const item = {
      id: newItemId(ITEM_ID_PREFIX[block.type]),
      ...PORTAL_BLOCK_DEFS[block.type].blankItem!(),
    };
    editor.changeListAt(listPath, (list) => [...list, item]);
    editor.openDrawer(block.id, item.id);
  };

  const onCardKey = (
    event: KeyboardEvent<HTMLElement>,
    index: number,
    id: string
  ) => {
    if (!event.altKey) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -1 : 1;
    if (index + delta < 0 || index + delta >= cards.length) return;
    editor.changeListAt(listPath, (list) => moveItem(list, index, delta));
    pendingFocus.current = id;
  };

  return (
    <section className={handles.portalEditorCards} aria-label={schema.title}>
      <div className={handles.portalEditorCardsHead}>
        <h4>{schema.title}</h4>
        <span className={handles.portalEditorCardsCount} aria-live="polite">
          <b>{cards.length}</b> / {max}
        </span>
        <span className={handles.portalEditorCardsHint}>
          mín. {min} · clique num item para editar
        </span>
      </div>
      {schema.description && !schema['ui:collapsed'] && (
        <p className={handles.portalEditorCardsNote}>{schema.description}</p>
      )}
      <ol
        ref={listRef}
        className={handles.portalEditorCardList}
        onPointerDown={drag.onPointerDown}
      >
        {cards.map((card, index) => {
          const errors = editor.errorsInItem(listPath, index);
          const current = drawerItem === card.id;
          const dropGap = drag.target?.gap;
          const itemClass = [
            handles.portalEditorCardItem,
            drag.dragKey === card.id
              ? applyModifiers(handles.portalEditorCardItem, 'dragging')
              : '',
            dropGap === index
              ? applyModifiers(handles.portalEditorCardItem, 'drop-before')
              : '',
            dropGap === index + 1 && index === cards.length - 1
              ? applyModifiers(handles.portalEditorCardItem, 'drop-after')
              : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={card.id} className={itemClass}>
              {homeCount !== null &&
                index === homeCount &&
                cards.length > homeCount && (
                  <p className={handles.portalEditorCardDivider}>
                    acima, na home · abaixo, só em “Ver todas”
                  </p>
                )}
              <button
                type="button"
                className={`${handles.portalEditorCardButton}${
                  current
                    ? ` ${applyModifiers(handles.portalEditorCardButton, 'current')}`
                    : ''
                }${errors > 0 ? ` ${applyModifiers(handles.portalEditorCardButton, 'error')}` : ''}`}
                data-card={card.id}
                aria-current={current ? 'true' : undefined}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onClick={() => editor.openDrawer(block.id, card.id)}
                onKeyDown={(event) => onCardKey(event, index, card.id)}
              >
                <span
                  className={handles.portalEditorCardGrip}
                  data-drag-handle={card.id}
                  aria-hidden="true"
                >
                  <GripIcon />
                </span>
                <span
                  className={handles.portalEditorCardThumb}
                  style={
                    card.image
                      ? {
                          backgroundImage: `url(${JSON.stringify(card.image)})`,
                        }
                      : undefined
                  }
                  aria-hidden="true"
                >
                  {card.image ? null : card.glyph}
                </span>
                <span className={handles.portalEditorCardText}>
                  {card.kicker && (
                    <span className={handles.portalEditorCardKicker}>
                      {card.kicker}
                    </span>
                  )}
                  <b className={handles.portalEditorCardTitle}>
                    {card.title.trim() || 'Sem título'}
                  </b>
                </span>
                {errors > 0 && (
                  <span className={handles.portalEditorCardBadge}>
                    <AlertIcon />
                    {errors}
                    <span className={shared.portalEditorSrOnly}>
                      {errors === 1 ? ' erro' : ' erros'}
                    </span>
                  </span>
                )}
                <PencilIcon />
              </button>
            </li>
          );
        })}
      </ol>
      {listError && (
        <p className={handles.portalEditorCardsError} role="alert">
          <AlertIcon />
          {listError}
        </p>
      )}
      <button
        type="button"
        className={handles.portalEditorCardAdd}
        disabled={cards.length >= max}
        onClick={addItem}
      >
        <PlusIcon />
        Adicionar {noun?.one}
      </button>
    </section>
  );
};

export default ItemCards;
