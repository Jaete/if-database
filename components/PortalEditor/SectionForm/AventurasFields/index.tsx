'use client';

import type { IPortalQuest } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import ListEditor from '../../../ListEditor';
import { useListSection } from '../useListSection';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Aventuras: o mural em destaque. */
const AventurasFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalQuest>(editor, 'quests', 'quest', () => ({
    symbol: '⚔',
    title: '',
    status: '',
    copy: '',
    preview: '',
    image: '',
  }));

  return (
    <ListEditor<IPortalQuest>
      {...list}
      id="portal-quests"
      heading="Aventuras"
      hideHeading
      min={PORTAL_LIST_MIN.quests}
      max={PORTAL_LIST_MAX.quests}
      homeCount={PORTAL_HOME_COUNTS.quests}
      seeAllLabel={editor.content!.headings.quests.action}
      noun={{ one: 'aventura', many: 'aventuras', feminine: true }}
      addLabel="Adicionar aventura"
      itemTitle={(item) => item.title}
      itemSubtitle={(item) => item.status}
      itemImage={(item) => item.image}
      renderBody={(_, index) => {
        const at = (field: string) => `quests.${index}.${field}`;
        return (
          <div className={handles.portalEditorGrid}>
            {f.text(at('title'), 'Título', PORTAL_TEXT.title)}
            {f.symbol(at('symbol'))}
            {f.text(at('status'), 'Situação', PORTAL_TEXT.status, {
              hint: 'Região · situação. Ex.: Luvret · Vagas abertas',
            })}
            {f.text(at('preview'), 'Resumo na lista', PORTAL_TEXT.preview)}
            {f.full(
              f.text(at('copy'), 'Texto do diálogo', PORTAL_TEXT.copy, {
                multiline: true,
              })
            )}
            {f.full(f.image(at('image'), 'Imagem', 'square'))}
          </div>
        );
      }}
    />
  );
};

export default AventurasFields;
