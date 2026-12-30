'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  InfoIcon,
  PlusIcon,
  TrashIcon,
} from '../Icons';
import ListEditorHandles from './handles';
import '@/styles/components/listEditor.scss';

interface IProps<T extends { id: string }> {
  /** Prefixo dos ids da lista (liga o botão ao corpo do item). */
  id: string;
  heading: string;
  /** Esconde o título visualmente (a seção já tem o próprio). */
  hideHeading?: boolean;
  items: readonly T[];
  min?: number;
  max: number;
  noun: { one: string; many: string; feminine?: boolean };
  addLabel: string;
  openIds: ReadonlySet<string>;
  onToggle: (itemId: string) => void;
  itemTitle: (item: T) => string;
  itemSubtitle?: (item: T) => string;
  /** Símbolo ou imagem da miniatura (a imagem vence). */
  itemGlyph?: (item: T) => ReactNode;
  itemImage?: (item: T) => string;
  /** Erros visíveis do item, para o selo vermelho. */
  errorCount?: (item: T, index: number) => number;
  onAdd: () => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onRemove: (index: number) => void;
  /** Aviso extra na confirmação de remover (ex.: o item é usado em outro lugar). */
  removeNote?: (item: T) => string | null;
  renderBody: (item: T, index: number) => ReactNode;
  /** Quantos itens a home mostra; o resto só em "ver todas" (se houver). */
  homeCount?: number;
  /** Nome do botão que leva ao resto (ex.: "Ver todas"); sem ele, o resto fica fora da home. */
  seeAllLabel?: string;
}

/** Lista editável: recolher, subir, descer, remover e adicionar itens. */
const ListEditor = <T extends { id: string }>({
  id,
  heading,
  hideHeading,
  items,
  min = 0,
  max,
  noun,
  addLabel,
  openIds,
  onToggle,
  itemTitle,
  itemSubtitle,
  itemGlyph,
  itemImage,
  errorCount,
  onAdd,
  onMove,
  onRemove,
  removeNote,
  renderBody,
  homeCount,
  seeAllLabel,
}: IProps<T>) => {
  const handles = useCssHandles(ListEditorHandles);
  const rootRef = useRef<HTMLDivElement>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Foco a restaurar depois que a lista se reorganiza ou ganha um item.
  const pendingFocus = useRef<
    { kind: 'move'; id: string; delta: -1 | 1 } | { kind: 'add' } | null
  >(null);

  useEffect(() => {
    const pending = pendingFocus.current;
    pendingFocus.current = null;
    const root = rootRef.current;
    if (!pending || !root) return;
    if (pending.kind === 'move') {
      const button = root.querySelector<HTMLButtonElement>(
        `[data-move="${pending.id}:${pending.delta}"]`
      );
      const fallback = root.querySelector<HTMLElement>(
        `[data-toggle="${pending.id}"]`
      );
      (button && !button.disabled ? button : fallback)?.focus();
    } else {
      const bodies = root.querySelectorAll<HTMLElement>('[data-body]');
      bodies[bodies.length - 1]
        ?.querySelector<HTMLElement>('input, textarea, select, button')
        ?.focus();
    }
  });

  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmId) confirmRef.current?.focus();
  }, [confirmId]);

  const modifier = (handle: string, on: boolean, name: string) =>
    on ? ` ${applyModifiers(handle, name)}` : '';
  const feminine = !!noun.feminine;
  const full = items.length >= max;
  const titleOf = (item: T) => itemTitle(item).trim() || 'Sem título';

  const closeConfirm = (itemId: string) => {
    setConfirmId(null);
    // O botão de remover continua no lugar: devolve o foco a ele.
    requestAnimationFrame(() =>
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-remove="${itemId}"]`)
        ?.focus()
    );
  };

  return (
    <section
      ref={rootRef}
      className={handles.listEditor}
      aria-labelledby={`${id}-heading`}
    >
      <div className={handles.listEditorHeader}>
        <h4
          id={`${id}-heading`}
          className={`${handles.listEditorHeading}${
            hideHeading ? ` ${handles.listEditorSrOnly}` : ''
          }`}
        >
          {heading}
        </h4>
        <span className={handles.listEditorCount} aria-live="polite">
          <b>{items.length}</b> de {max} {noun.many}
        </span>
      </div>

      {homeCount !== undefined && (
        <p className={handles.listEditorNote}>
          <InfoIcon />
          <span>
            <b>
              Só {feminine ? 'as' : 'os'} {homeCount}{' '}
              {feminine ? 'primeiras aparecem' : 'primeiros aparecem'} na home.
            </b>{' '}
            {homeCount < max
              ? seeAllLabel
                ? `${feminine ? 'As outras aparecem' : 'Os outros aparecem'} em “${seeAllLabel}”. `
                : `${feminine ? 'As outras ficam guardadas, mas não aparecem' : 'Os outros ficam guardados, mas não aparecem'} na home. `
              : ''}
            Use subir e descer para escolher quais ficam em destaque.
          </span>
        </p>
      )}

      <ol className={handles.listEditorItems}>
        {items.map((item, index) => {
          const open = openIds.has(item.id);
          const errors = errorCount?.(item, index) ?? 0;
          const title = titleOf(item);
          const image = itemImage?.(item);
          const glyph = itemGlyph?.(item);
          const subtitle = itemSubtitle?.(item);
          const onHome = homeCount !== undefined && index < homeCount;
          const bodyId = `${id}-${item.id}-body`;
          return (
            <Fragment key={item.id}>
              <li
                className={`${handles.listEditorItem}${modifier(
                  handles.listEditorItem,
                  open,
                  'open'
                )}${modifier(handles.listEditorItem, errors > 0, 'error')}${modifier(
                  handles.listEditorItem,
                  onHome,
                  'home'
                )}`}
              >
                <div className={handles.listEditorItemHead}>
                  <button
                    type="button"
                    className={handles.listEditorToggle}
                    aria-expanded={open}
                    aria-controls={open ? bodyId : undefined}
                    data-toggle={item.id}
                    onClick={() => onToggle(item.id)}
                  >
                    <span
                      className={handles.listEditorNumber}
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    {(image || glyph) && (
                      <span
                        className={handles.listEditorThumb}
                        style={
                          image
                            ? {
                                backgroundImage: `url(${JSON.stringify(image)})`,
                              }
                            : undefined
                        }
                        aria-hidden="true"
                      >
                        {image ? null : glyph}
                      </span>
                    )}
                    <span className={handles.listEditorText}>
                      <b
                        className={`${handles.listEditorTitle}${modifier(
                          handles.listEditorTitle,
                          !itemTitle(item).trim(),
                          'empty'
                        )}`}
                      >
                        {title}
                      </b>
                      {subtitle && (
                        <span className={handles.listEditorSubtitle}>
                          {subtitle}
                        </span>
                      )}
                    </span>
                    {errors > 0 && (
                      <span className={handles.listEditorBadge}>
                        <AlertIcon />
                        {errors}
                        <span className={handles.listEditorSrOnly}>
                          {errors === 1 ? ' erro' : ' erros'}
                        </span>
                      </span>
                    )}
                    <ChevronDownIcon
                      className={`${handles.listEditorChevron}${modifier(
                        handles.listEditorChevron,
                        open,
                        'open'
                      )}`}
                    />
                  </button>
                  <div className={handles.listEditorActions}>
                    <button
                      type="button"
                      className={handles.listEditorIconButton}
                      aria-label={`Subir “${title}”`}
                      disabled={index === 0}
                      data-move={`${item.id}:-1`}
                      onClick={() => {
                        pendingFocus.current = {
                          kind: 'move',
                          id: item.id,
                          delta: -1,
                        };
                        onMove(index, -1);
                      }}
                    >
                      <ArrowUpIcon />
                    </button>
                    <button
                      type="button"
                      className={handles.listEditorIconButton}
                      aria-label={`Descer “${title}”`}
                      disabled={index === items.length - 1}
                      data-move={`${item.id}:1`}
                      onClick={() => {
                        pendingFocus.current = {
                          kind: 'move',
                          id: item.id,
                          delta: 1,
                        };
                        onMove(index, 1);
                      }}
                    >
                      <ArrowDownIcon />
                    </button>
                    <button
                      type="button"
                      className={`${handles.listEditorIconButton} ${applyModifiers(
                        handles.listEditorIconButton,
                        'danger'
                      )}`}
                      aria-label={`Remover “${title}”`}
                      title={
                        items.length <= min
                          ? `Precisa de ao menos ${min}`
                          : undefined
                      }
                      disabled={items.length <= min}
                      data-remove={item.id}
                      onClick={() => setConfirmId(item.id)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
                {confirmId === item.id && (
                  <div
                    className={handles.listEditorConfirm}
                    role="group"
                    aria-label="Confirmar remoção"
                  >
                    <p className={handles.listEditorConfirmText}>
                      Remover <b>{title}</b>? Some da home só quando alguém
                      publicar.
                      {removeNote?.(item) && ` ${removeNote(item)}`}
                    </p>
                    <button
                      ref={confirmRef}
                      type="button"
                      className={`${handles.listEditorConfirmButton} ${applyModifiers(
                        handles.listEditorConfirmButton,
                        'danger'
                      )}`}
                      onClick={() => {
                        setConfirmId(null);
                        onRemove(index);
                      }}
                    >
                      Remover
                    </button>
                    <button
                      type="button"
                      className={handles.listEditorConfirmButton}
                      onClick={() => closeConfirm(item.id)}
                    >
                      Cancelar
                    </button>
                  </div>
                )}
                {open && (
                  <div id={bodyId} className={handles.listEditorBody} data-body>
                    {renderBody(item, index)}
                  </div>
                )}
              </li>
              {homeCount !== undefined &&
                index === homeCount - 1 &&
                items.length > homeCount && (
                  <li className={handles.listEditorCut} aria-hidden="true">
                    Acima, na home · abaixo,{' '}
                    {seeAllLabel ? `só em “${seeAllLabel}”` : 'fora da home'}
                  </li>
                )}
            </Fragment>
          );
        })}
      </ol>

      <div className={handles.listEditorFooter}>
        <button
          type="button"
          className={handles.listEditorAdd}
          disabled={full}
          onClick={() => {
            pendingFocus.current = { kind: 'add' };
            onAdd();
          }}
        >
          <PlusIcon />
          {addLabel}
        </button>
        {full && (
          <span className={handles.listEditorHint}>
            Limite de {max} {noun.many}. Remova {feminine ? 'uma' : 'um'} para
            adicionar {feminine ? 'outra' : 'outro'}.
          </span>
        )}
      </div>
    </section>
  );
};

export default ListEditor;
