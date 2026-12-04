'use client';

import { useRef } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockScreen } from '../sections';
import { sectionDomId, sectionTitleDomId } from '../sectionDom';
import { PlusIcon, RowPairIcon, RowSingleIcon } from '../../Icons';
import BlockView from '../BlockView';
import SectionForm from '../SectionForm';
import PortalEditorHandles from '../handles';
import PortalStackHandles from './handles';
import { useActiveSection } from './useActiveSection';

interface IProps {
  editor: PortalEditorApi;
  onAdd: (target?: { rowId: string; side: 0 | 1 }) => void;
  onMove: (blockId: string) => void;
}

const SIDE_NAMES = ['Esquerda', 'Direita'] as const;

/**
 * The whole home on one scrollable page, in three labelled groups: the top of
 * the page (topo, menu), the core (rows and blocks as cards, with their empty
 * slots) and what is fixed at the end (rodapé, diálogos). The tree on the side
 * scrolls to a section instead of swapping the screen.
 */
const PortalStack = ({ editor, onAdd, onMove }: IProps) => {
  const handles = useCssHandles(PortalStackHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const containerRef = useRef<HTMLDivElement>(null);
  const content = editor.content!;
  const rows = content.rows;

  const signature = [
    'topo',
    'menu',
    ...rows.flatMap((row) =>
      row.blocks.flatMap((b) => (b ? [blockScreen(b.id)] : []))
    ),
    'rodape',
    'dialogos',
  ].join('|');
  useActiveSection(containerRef, signature, editor.setActiveSection);

  const button = (
    label: string,
    onClick: () => void,
    options: {
      disabled?: boolean;
      icon?: React.ReactNode;
      variant?: 'ghost' | 'secondary' | 'primary';
    } = {}
  ) => (
    <button
      key={label}
      type="button"
      className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, options.variant ?? 'ghost')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
      disabled={options.disabled}
      onClick={onClick}
    >
      {options.icon}
      {label}
    </button>
  );

  const group = (
    id: string,
    title: string,
    text: string,
    children: React.ReactNode,
    titleId?: string
  ) => (
    <section
      id={id}
      className={handles.portalEditorStackGroup}
      aria-labelledby={titleId ?? `${id}-title`}
    >
      <header className={handles.portalEditorStackGroupHead}>
        <h2
          id={titleId ?? `${id}-title`}
          className={handles.portalEditorStackGroupTitle}
          tabIndex={-1}
        >
          {title}
        </h2>
        <p className={handles.portalEditorStackGroupText}>{text}</p>
      </header>
      <div className={handles.portalEditorStackGroupBody}>{children}</div>
    </section>
  );

  return (
    <div ref={containerRef} className={handles.portalEditorStack}>
      {group(
        'portal-group-topo',
        'Topo da página',
        'O que aparece antes dos blocos: logo, hero e menu.',
        <>
          <SectionForm editor={editor} sectionId="topo" />
          <SectionForm editor={editor} sectionId="menu" />
        </>
      )}

      {group(
        sectionDomId('organizar'),
        'Núcleo',
        'Os blocos da home, de cima para baixo. Uma linha única tem um bloco; uma dupla tem dois, lado a lado (no celular, empilham). Clique num cartão para editar; arraste pela alça ou use “Mover”.',
        <>
          {rows.length === 0 && (
            <p className={handles.portalEditorStackGroupText}>
              A home ainda não tem blocos. Adicione uma linha ou um bloco.
            </p>
          )}
          <ol className={handles.portalEditorRows}>
            {rows.map((row, index) => {
              const full = row.blocks.filter((b) => b !== null).length;
              const pair = row.kind === 'pair';
              return (
                <li key={row.id} className={handles.portalEditorRow}>
                  <header className={handles.portalEditorRowHead}>
                    <p className={handles.portalEditorRowTitle}>
                      Linha {index + 1}
                      <span
                        className={`${handles.portalEditorRowKind}${
                          pair
                            ? ` ${applyModifiers(handles.portalEditorRowKind, 'pair')}`
                            : ''
                        }`}
                      >
                        {pair ? <RowPairIcon /> : <RowSingleIcon />}
                        {pair ? 'Dupla' : 'Única'}
                      </span>
                    </p>
                    <div className={handles.portalEditorRowActions}>
                      {button(
                        'Subir',
                        () => editor.moveRow(row.id, index - 1),
                        {
                          disabled: index === 0,
                        }
                      )}
                      {button(
                        'Descer',
                        () => editor.moveRow(row.id, index + 1),
                        { disabled: index === rows.length - 1 }
                      )}
                      {!pair &&
                        button(
                          'Transformar em dupla',
                          () => editor.setRowKind(row.id, 'pair'),
                          { icon: <RowPairIcon /> }
                        )}
                      {pair &&
                        full < 2 &&
                        button(
                          'Transformar em única',
                          () => editor.setRowKind(row.id, 'single'),
                          { icon: <RowSingleIcon /> }
                        )}
                      {pair &&
                        full === 2 &&
                        button('Separar em duas linhas', () =>
                          editor.splitRow(row.id)
                        )}
                      {pair &&
                        button('Trocar lados', () => editor.swapSides(row.id))}
                      {button('Remover linha', () =>
                        editor.requestRemoveRow(row.id)
                      )}
                    </div>
                  </header>
                  <ul className={handles.portalEditorRowSlots}>
                    {row.blocks.map((block, side) => (
                      <li key={side} className={handles.portalEditorRowSlot}>
                        {pair && (
                          <p className={handles.portalEditorRowSide}>
                            {SIDE_NAMES[side]}
                          </p>
                        )}
                        {block ? (
                          <BlockView
                            editor={editor}
                            blockId={block.id}
                            onMove={onMove}
                          />
                        ) : (
                          <div className={handles.portalEditorEmptySlot}>
                            <RowPairIcon />
                            <p>
                              <b>{`Encaixe vazio (${SIDE_NAMES[side].toLowerCase()}).`}</b>{' '}
                              {full === 1
                                ? 'Na home pública o outro bloco ocupa a largura toda.'
                                : 'Sem bloco aqui, a home não pode ser salva.'}
                            </p>
                            {button(
                              'Adicionar bloco no encaixe',
                              () =>
                                onAdd({ rowId: row.id, side: side as 0 | 1 }),
                              { icon: <PlusIcon />, variant: 'primary' }
                            )}
                            {pair &&
                              full < 2 &&
                              button(
                                'Transformar em única',
                                () => editor.setRowKind(row.id, 'single'),
                                { icon: <RowSingleIcon /> }
                              )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
          <div className={handles.portalEditorStackFoot}>
            {button('Nova linha única', () => editor.addRow('single'), {
              icon: <RowSingleIcon />,
              variant: 'secondary',
            })}
            {button('Nova linha dupla', () => editor.addRow('pair'), {
              icon: <RowPairIcon />,
              variant: 'secondary',
            })}
            {button('Adicionar bloco…', () => onAdd(), {
              icon: <PlusIcon />,
              variant: 'secondary',
            })}
          </div>
        </>,
        sectionTitleDomId('organizar')
      )}

      {group(
        'portal-group-fim',
        'Fixo no fim',
        'O que fecha a página, sempre depois dos blocos: rodapé e diálogos do menu.',
        <>
          <SectionForm editor={editor} sectionId="rodape" />
          <SectionForm editor={editor} sectionId="dialogos" />
        </>
      )}
    </div>
  );
};

export default PortalStack;
