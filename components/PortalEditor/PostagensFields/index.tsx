'use client';

import type { IPortalTopic } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_BLOCK_ITEMS,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { InfoIcon } from '../../Icons';
import ListEditor from '../../ListEditor';
import { getIn, portalFieldId } from '../paths';
import HeadingFields from '../HeadingFields';
import { useListSection } from '../useListSection';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../SectionForm/handles';

interface IProps {
  editor: PortalEditorApi;
  /** Path of the block: `rows.N.blocks.M`. */
  base: string;
}

/** Postagens: as últimas do fórum, digitadas à mão. */
const PostagensFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalTopic>(
    editor,
    `${base}.items`,
    'topic',
    () => ({
      icon: '◇',
      category: '',
      label: '',
      title: '',
      author: '',
      copy: '',
      replies: 0,
      views: 0,
      lastPoster: '',
      lastWhen: '',
    })
  );

  return (
    <>
      <HeadingFields editor={editor} base={base} heading />
      <p className={handles.portalEditorFuture}>
        <InfoIcon />
        <span>
          <b>Por enquanto, as postagens são digitadas.</b> No futuro, poderão
          vir sozinhas do fórum.
        </span>
      </p>
      <ListEditor<IPortalTopic>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Postagens"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.topics}
        seeAllLabel={
          (getIn(editor.content, `${base}.heading.action`) as string) ||
          undefined
        }
        noun={{ one: 'postagem', many: 'postagens', feminine: true }}
        addLabel="Adicionar postagem"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => `${item.label} · ${item.author}`}
        itemGlyph={(item) => item.icon}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.full(
                f.text(at('title'), 'Título do tópico', PORTAL_TEXT.title)
              )}
              {f.symbol(at('icon'), 'Ícone')}
              {f.text(at('author'), 'Autor', PORTAL_TEXT.short * 2)}
              {f.text(at('label'), 'Rótulo na lista', PORTAL_TEXT.label, {
                hint: 'Ex.: On RPG',
              })}
              {f.text(
                at('category'),
                'Categoria no diálogo',
                PORTAL_TEXT.label,
                { hint: 'Ex.: Em jogo' }
              )}
              {f.full(
                f.text(at('copy'), 'Resumo', PORTAL_TEXT.copy, {
                  multiline: true,
                })
              )}
              {f.number(at('replies'), 'Respostas')}
              {f.number(at('views'), 'Visualizações')}
              {f.text(
                at('lastPoster'),
                'Última resposta de',
                PORTAL_TEXT.short * 2
              )}
              {f.text(at('lastWhen'), 'Quando', PORTAL_TEXT.short, {
                hint: 'Texto livre. Ex.: há 12 min',
              })}
            </div>
          );
        }}
      />
    </>
  );
};

export default PostagensFields;
