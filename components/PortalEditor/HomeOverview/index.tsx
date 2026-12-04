'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { blockNames, blockScreen } from '../sections';
import { BLOCK_ICONS } from '../blockMeta';
import { PlusIcon, RowPairIcon, RowSingleIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import HomeOverviewHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  onAdd: (target?: { rowId: string; side: 0 | 1 }) => void;
}

/**
 * "Home": the rows from top to bottom, with their empty slots. The place to
 * fix what the tree cannot show (an empty slot reported by validation) and to
 * add rows without a block.
 */
const HomeOverview = ({ editor, onAdd }: IProps) => {
  const handles = useCssHandles(HomeOverviewHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;
  const names = blockNames(content);
  const rows = content.rows;

  const button = (
    label: string,
    onClick: () => void,
    options: { disabled?: boolean; icon?: React.ReactNode } = {}
  ) => (
    <button
      type="button"
      className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'ghost')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
      disabled={options.disabled}
      onClick={onClick}
    >
      {options.icon}
      {label}
    </button>
  );

  return (
    <div className={handles.portalEditorOverview}>
      <header>
        <h3
          id="portal-editor-section-title"
          className={handles.portalEditorOverviewTitle}
          tabIndex={-1}
        >
          Home
        </h3>
        <p className={handles.portalEditorOverviewText}>
          As linhas da home, de cima para baixo. Uma linha única tem um bloco;
          uma dupla tem dois, lado a lado. Para mover, use a árvore ao lado.
        </p>
      </header>
      <ol className={handles.portalEditorOverviewRows}>
        {rows.map((row, index) => {
          const full = row.blocks.filter((b) => b !== null).length;
          return (
            <li key={row.id} className={handles.portalEditorOverviewRow}>
              <p className={handles.portalEditorOverviewRowTitle}>
                Linha {index + 1} · {row.kind === 'pair' ? 'dupla' : 'única'}
              </p>
              <ul className={handles.portalEditorOverviewSlots}>
                {row.blocks.map((block, side) => (
                  <li key={side} className={handles.portalEditorOverviewSlot}>
                    {block ? (
                      <>
                        {BLOCK_ICONS[block.type]}
                        <b>{names.get(block.id) ?? block.id}</b>
                        {button('Abrir', () =>
                          editor.selectScreen(blockScreen(block.id))
                        )}
                      </>
                    ) : (
                      <>
                        <span>
                          {side === 0 ? 'Esquerda' : 'Direita'} · vazio
                        </span>
                        {button(
                          'Adicionar bloco',
                          () => onAdd({ rowId: row.id, side: side as 0 | 1 }),
                          { icon: <PlusIcon /> }
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <div className={handles.portalEditorOverviewActions}>
                {button('Subir', () => editor.moveRow(row.id, index - 1), {
                  disabled: index === 0,
                })}
                {button('Descer', () => editor.moveRow(row.id, index + 1), {
                  disabled: index === rows.length - 1,
                })}
                {row.kind === 'single'
                  ? button(
                      'Transformar em dupla',
                      () => editor.setRowKind(row.id, 'pair'),
                      { icon: <RowPairIcon /> }
                    )
                  : full < 2 &&
                    button(
                      'Transformar em única',
                      () => editor.setRowKind(row.id, 'single'),
                      { icon: <RowSingleIcon /> }
                    )}
                {row.kind === 'pair' &&
                  full === 2 &&
                  button('Separar em duas linhas', () =>
                    editor.splitRow(row.id)
                  )}
                {row.kind === 'pair' &&
                  button('Trocar lados', () => editor.swapSides(row.id))}
                {button('Remover linha', () => editor.requestRemoveRow(row.id))}
              </div>
            </li>
          );
        })}
      </ol>
      <div className={handles.portalEditorOverviewActions}>
        {button('Nova linha única', () => editor.addRow('single'), {
          icon: <RowSingleIcon />,
        })}
        {button('Nova linha dupla', () => editor.addRow('pair'), {
          icon: <RowPairIcon />,
        })}
        {button('Adicionar bloco…', () => onAdd(), { icon: <PlusIcon /> })}
      </div>
    </div>
  );
};

export default HomeOverview;
