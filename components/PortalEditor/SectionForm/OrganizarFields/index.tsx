'use client';

import type { IPortalRow } from '@/db/portal/portal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { blockNames, blockScreen } from '../../sections';
import BlockAdder from '../../BlockAdder';
import PortalEditorHandles from '../../handles';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/**
 * Arrangement of the home as a list of rows: kind, slots, empty slots to fill.
 * A simple stand-in for the tree of the final panel.
 */
const OrganizarFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;
  const names = blockNames(content);
  const rows = content.rows;

  const button = (label: string, onClick: () => void, disabled = false) => (
    <button
      type="button"
      className={`${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'ghost')} ${applyModifiers(shared.portalEditorButton, 'sm')}`}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const row = (item: IPortalRow, index: number) => {
    const full = item.blocks.filter((b) => b !== null).length;
    return (
      <li key={item.id} className={handles.portalEditorRow}>
        <p className={handles.portalEditorRowTitle}>
          Linha {index + 1} · {item.kind === 'pair' ? 'dupla' : 'única'}
        </p>
        <ul className={handles.portalEditorRowSlots}>
          {item.blocks.map((block, side) => (
            <li key={side} className={handles.portalEditorRowSlot}>
              {block ? (
                <>
                  <b>{names.get(block.id) ?? block.id}</b>
                  {button('Editar', () =>
                    editor.selectScreen(blockScreen(block.id))
                  )}
                </>
              ) : (
                <>
                  <span>{side === 0 ? 'Esquerda' : 'Direita'} · vazio</span>
                  <BlockAdder
                    id={`portal-slot-${item.id}-${side}`}
                    addLabel="Adicionar aqui"
                    onAdd={(type) =>
                      editor.addBlock(type, {
                        kind: 'slot',
                        rowId: item.id,
                        side: side as 0 | 1,
                      })
                    }
                  />
                </>
              )}
            </li>
          ))}
        </ul>
        <div className={handles.portalEditorRowActions}>
          {button(
            'Subir',
            () => editor.moveRow(item.id, index - 1),
            index === 0
          )}
          {button(
            'Descer',
            () => editor.moveRow(item.id, index + 1),
            index === rows.length - 1
          )}
          {item.kind === 'single'
            ? button('Transformar em dupla', () =>
                editor.setRowKind(item.id, 'pair')
              )
            : button('Transformar em única', () =>
                editor.setRowKind(item.id, 'single')
              )}
          {item.kind === 'pair' &&
            full === 2 &&
            button('Separar em duas linhas', () => editor.splitRow(item.id))}
          {item.kind === 'pair' &&
            button('Trocar lados', () => editor.swapSides(item.id))}
          {button('Remover linha', () => editor.removeRow(item.id))}
        </div>
      </li>
    );
  };

  return (
    <div className={handles.portalEditorCard}>
      <ol className={handles.portalEditorRows}>{rows.map(row)}</ol>
      {button('Nova linha única', () => editor.addRow('single'))}
      {button('Nova linha dupla', () => editor.addRow('pair'))}
      <BlockAdder
        id="portal-organize-add"
        addLabel="Adicionar bloco em nova linha"
        onAdd={(type) => editor.addBlock(type)}
      />
    </div>
  );
};

export default OrganizarFields;
