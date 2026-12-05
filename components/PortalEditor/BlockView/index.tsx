'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { FormValue } from '@/lib/formSchema/types';
import type { PortalEditorApi } from '../usePortalEditor';
import {
  PORTAL_BLOCK_DEFS,
  blockNames,
  blockScreen,
  portalAnchorSuggestions,
} from '../sections';
import { sectionDomId, sectionTitleDomId } from '../sectionDom';
import { locate } from '../rows';
import { blockHeading } from '../blockMeta';
import { portalFieldId } from '../paths';
import { PORTAL_BLOCK_SCHEMAS } from '../schemas';
import { originOf } from '../feedSource';
import { FEED_WIDGETS } from '../feedWidgets';
import type { IBlockHost } from '../blockHost';
import SchemaForm from '../../SchemaForm';
import type { WidgetComponent } from '../../SchemaForm/registry';
import ItemCards from '../ItemCards';
import OnlineNow from '../OnlineNow';
import {
  AnchorIcon,
  CopyIcon,
  MoveIcon,
  RowPairIcon,
  RowSingleIcon,
  RssIcon,
  TrashIcon,
} from '../../Icons';
import PortalEditorHandles from '../handles';
import BlockViewHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  blockId: string;
  onMove: (blockId: string) => void;
}

/** A list of objects: compact cards in the block, each one opens in the drawer. */
const ItemList: WidgetComponent = ({ host, field }) => {
  const { editor, block, base } = host as IBlockHost;
  if (block.type === 'map' || block.type === 'online') return null;
  return (
    <ItemCards
      editor={editor}
      block={block}
      base={base}
      schema={field.schema}
    />
  );
};

const WIDGETS = { 'object-list': ItemList, ...FEED_WIDGETS };

/**
 * One block of the stack, edited right in its card: the form is drawn from the
 * block type's JSON Schema (header, "Ver todas", texts, the cards of its items).
 * Only an item opens in the drawer.
 */
const BlockView = ({ editor, blockId, onMove }: IProps) => {
  const handles = useCssHandles(BlockViewHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const content = editor.content!;
  const at = locate(content.rows, blockId);
  const block = at ? content.rows[at.row].blocks[at.side] : null;
  if (!at || !block) return null;

  const row = content.rows[at.row];
  const names = blockNames(content);
  const def = PORTAL_BLOCK_DEFS[block.type];
  const base = `rows.${at.row}.blocks.${at.side}`;
  const heading = blockHeading(block).trim() || def.name;
  const sectionId = blockScreen(block.id);
  const origin = originOf(block, row.kind === 'pair');
  const partner = row.blocks.find((b) => b !== null && b.id !== block.id);

  const button = (variant: 'secondary' | 'ghost' | 'danger' | 'primary') =>
    `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, variant)} ${applyModifiers(shared.portalEditorButton, 'sm')}`;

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
            {origin && (
              <span
                className={`${handles.portalEditorBlockTag} ${applyModifiers(
                  handles.portalEditorBlockTag,
                  origin.mode
                )}`}
              >
                {origin.mode === 'auto' && <RssIcon />}
                {origin.tag}
              </span>
            )}
            <span>
              {def.name} · {def.description}
            </span>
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
            onClick={() => editor.duplicateBlock(block.id)}
          >
            <CopyIcon />
            Duplicar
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

      <div className={handles.portalEditorBlockBody}>
        <SchemaForm
          schema={PORTAL_BLOCK_SCHEMAS[block.type]}
          data={block as unknown as FormValue}
          path={base}
          scope={block.id}
          stash={editor.formStash}
          onEdit={editor.edit}
          errorOf={editor.errorOf}
          errorsUnder={editor.errorsUnder}
          idOf={portalFieldId}
          announce={editor.announce}
          suggestions={portalAnchorSuggestions(content)}
          widgets={WIDGETS}
          host={{ editor, block, base } satisfies IBlockHost}
        />
        {block.type === 'online' && (
          <OnlineNow onRenewed={editor.refreshPreview} />
        )}
      </div>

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
