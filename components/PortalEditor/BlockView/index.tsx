'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { IPortalBlock } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { PORTAL_BLOCK_DEFS, blockNames, blockScreen } from '../sections';
import { sectionDomId, sectionTitleDomId } from '../sectionDom';
import { locate } from '../rows';
import { moveItem, newItemId } from '../listOps';
import {
  ITEMS_MAX,
  ITEM_ID_PREFIX,
  ITEM_NOUNS,
  blockHeading,
  homeCountOf,
  itemCards,
} from '../blockMeta';
import {
  AlertIcon,
  AnchorIcon,
  GripIcon,
  MoveIcon,
  PencilIcon,
  PlusIcon,
  RowPairIcon,
  RowSingleIcon,
  TrashIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import { useCardDrag } from './useCardDrag';
import BlockViewHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  blockId: string;
  onMove: (blockId: string) => void;
}

/** What the "block header" box shows: the values that live in the drawer. */
function headerValues(block: IPortalBlock): { label: string; value: string }[] {
  if (block.type === 'map') {
    return [
      { label: 'Título', value: block.title },
      { label: 'Botão', value: block.action.label },
    ];
  }
  if ('heading' in block) {
    return [
      { label: 'Título', value: block.heading.title },
      { label: 'Ícone', value: block.heading.icon },
      { label: 'Botão', value: block.heading.action },
      { label: 'Título da janela', value: block.heading.indexTitle },
    ];
  }
  return [
    { label: 'Título', value: block.title },
    { label: 'Rótulo nos diálogos', value: block.label },
  ];
}

/**
 * One block of the stack: its cards (thumbnail, kind, title), the
 * line between what shows on the home and what only shows in "Ver todas", and
 * the box with the block header. Editing happens in the drawer.
 */
const BlockView = ({ editor, blockId, onMove }: IProps) => {
  const handles = useCssHandles(BlockViewHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const listRef = useRef<HTMLOListElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const content = editor.content!;
  const at = locate(content.rows, blockId);
  const block = at ? content.rows[at.row].blocks[at.side] : null;
  const cards = block ? itemCards(block) : [];
  const drag = useCardDrag(
    editor,
    listRef,
    cards,
    at ? `rows.${at.row}.blocks.${at.side}.items` : ''
  );

  // After a reorder the card keeps the focus where it landed.
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus();
  });

  if (!at || !block) return null;
  const row = content.rows[at.row];
  const names = blockNames(content);
  const def = PORTAL_BLOCK_DEFS[block.type];
  const base = `rows.${at.row}.blocks.${at.side}`;
  const heading = blockHeading(block).trim() || def.name;
  const isMap = block.type === 'map';
  const noun = isMap ? null : ITEM_NOUNS[block.type];
  const homeCount = homeCountOf(block.type);
  const filled = row.blocks.filter((b) => b !== null);
  const sectionId = blockScreen(block.id);
  const partner = filled.find((b) => b.id !== block.id);
  const drawerItem =
    editor.drawer?.blockId === block.id ? editor.drawer.itemId : null;
  const drawerOnBox =
    editor.drawer?.blockId === block.id && editor.drawer.itemId === null;
  const listError = editor.errorOf(`${base}.items`);

  const button = (variant: 'secondary' | 'ghost' | 'danger' | 'primary') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)} ${applyModifiers(shared.portalEditorButton, 'sm')}`;

  const addItem = () => {
    if (isMap || !noun || cards.length >= ITEMS_MAX) return;
    const item = {
      id: newItemId(ITEM_ID_PREFIX[block.type as keyof typeof ITEM_ID_PREFIX]),
      ...PORTAL_BLOCK_DEFS[block.type].blankItem!(),
    };
    editor.changeListAt(`${base}.items`, (list) => [...list, item]);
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
    editor.changeListAt(`${base}.items`, (list) =>
      moveItem(list, index, delta)
    );
    pendingFocus.current = id;
  };

  return (
    <div
      id={sectionDomId(sectionId)}
      data-section={sectionId}
      className={`${handles.portalEditorBlock}${
        editor.flash === sectionId
          ? ` ${applyModifiers(handles.portalEditorBlock, 'flash')}`
          : ''
      }`}
    >
      <header className={handles.portalEditorBlockHead}>
        <div>
          <h3
            id={sectionTitleDomId(sectionId)}
            className={handles.portalEditorBlockTitle}
            tabIndex={-1}
          >
            {heading}
          </h3>
          <p className={handles.portalEditorBlockText}>
            {def.name} · {def.description}
          </p>
        </div>
        <div className={handles.portalEditorBlockActions}>
          <button
            type="button"
            className={button('secondary')}
            onClick={() => onMove(block.id)}
          >
            <MoveIcon />
            Mover
          </button>
          <button
            type="button"
            className={button('ghost')}
            onClick={() => editor.requestRemoveBlock(block.id)}
          >
            <TrashIcon />
            Remover bloco
          </button>
        </div>
      </header>

      {isMap ? (
        <button
          type="button"
          className={`${handles.portalEditorCardButton} ${applyModifiers(handles.portalEditorCardButton, 'map')}${
            drawerOnBox
              ? ` ${applyModifiers(handles.portalEditorCardButton, 'current')}`
              : ''
          }`}
          data-block-box={block.id}
          onClick={() => editor.openDrawer(block.id)}
        >
          <span
            className={handles.portalEditorCardThumb}
            style={
              block.image
                ? { backgroundImage: `url(${JSON.stringify(block.image)})` }
                : undefined
            }
            aria-hidden="true"
          />
          <span className={handles.portalEditorCardText}>
            <span className={handles.portalEditorCardKicker}>
              {block.eyebrow || 'Sem texto de apoio'}
            </span>
            <b className={handles.portalEditorCardTitle}>{block.title}</b>
            <span className={handles.portalEditorCardKicker}>
              {block.items.filter(Boolean).length} linhas de texto
            </span>
          </span>
          <PencilIcon />
        </button>
      ) : (
        <section
          className={handles.portalEditorCards}
          aria-label="Itens do bloco"
        >
          <div className={handles.portalEditorCardsHead}>
            <h4>
              {noun && noun.many.charAt(0).toUpperCase() + noun.many.slice(1)}
            </h4>
            <span className={handles.portalEditorCardsCount} aria-live="polite">
              <b>{cards.length}</b> / {ITEMS_MAX}
            </span>
          </div>
          <ol
            ref={listRef}
            className={handles.portalEditorCardList}
            onPointerDown={drag.onPointerDown}
          >
            {cards.map((card, index) => {
              const errors = editor.errorsInItem(`${base}.items`, index);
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
            disabled={cards.length >= ITEMS_MAX}
            onClick={addItem}
          >
            <PlusIcon />
            Adicionar {noun?.one}
          </button>
        </section>
      )}

      <button
        type="button"
        className={`${handles.portalEditorBox}${
          drawerOnBox && !isMap
            ? ` ${applyModifiers(handles.portalEditorBox, 'current')}`
            : ''
        }`}
        data-block-box={isMap ? undefined : block.id}
        onClick={() => editor.openDrawer(block.id)}
      >
        <span className={handles.portalEditorBoxLabel}>
          <PencilIcon />
          {isMap ? 'Textos, imagem e botão do mapa' : 'Cabeçalho do bloco'}
        </span>
        <span className={handles.portalEditorBoxValues}>
          {headerValues(block).map((entry) => (
            <span key={entry.label} className={handles.portalEditorBoxValue}>
              <small>{entry.label}</small> {entry.value || '—'}
            </span>
          ))}
        </span>
      </button>

      <p className={handles.portalEditorFact}>
        <AnchorIcon />
        <span>
          Endereço do bloco: <code>#{block.id}</code>. Criado junto com o bloco;
          não muda com o título, então os links do menu não quebram.
        </span>
      </p>
      <p className={handles.portalEditorFact}>
        {row.kind === 'pair' ? <RowPairIcon /> : <RowSingleIcon />}
        <span>
          {row.kind === 'pair' && partner ? (
            <>
              Em dupla com <b>{names.get(partner.id)}</b>: na home, cada um
              ocupa metade da largura; no celular, empilham.
            </>
          ) : row.kind === 'pair' ? (
            'Dupla com um só bloco: na home ele ocupa a largura toda.'
          ) : (
            'Linha única: ocupa a largura toda.'
          )}
        </span>
      </p>
    </div>
  );
};

export default BlockView;
