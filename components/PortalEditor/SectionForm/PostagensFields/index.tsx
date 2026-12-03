'use client';

import type { IPortalTopic } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { InfoIcon } from '../../../Icons';
import ListEditor from '../../../ListEditor';
import { useListSection } from '../useListSection';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Postagens: as últimas do fórum, digitadas à mão. */
const PostagensFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalTopic>(editor, 'topics', 'topic', () => ({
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
  }));

  return (
    <>
      <p className={handles.portalEditorFuture}>
        <InfoIcon />
        <span>
          <b>Por enquanto, as postagens são digitadas.</b> No futuro, poderão
          vir sozinhas do fórum.
        </span>
      </p>
      <ListEditor<IPortalTopic>
        {...list}
        id="portal-topics"
        heading="Postagens"
        hideHeading
        min={PORTAL_LIST_MIN.topics}
        max={PORTAL_LIST_MAX.topics}
        homeCount={PORTAL_HOME_COUNTS.topics}
        seeAllLabel={editor.content!.headings.topics.action}
        noun={{ one: 'postagem', many: 'postagens', feminine: true }}
        addLabel="Adicionar postagem"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => `${item.label} · ${item.author}`}
        itemGlyph={(item) => item.icon}
        renderBody={(_, index) => {
          const at = (field: string) => `topics.${index}.${field}`;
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
