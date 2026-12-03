'use client';

import type { IPortalNews } from '@/db/portal/portal';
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

/** Notícias: da mais nova para a mais antiga. */
const NoticiasFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalNews>(editor, 'news', 'news', () => ({
    date: '',
    title: '',
    copy: '',
    image: '',
  }));

  return (
    <ListEditor<IPortalNews>
      {...list}
      id="portal-news"
      heading="Notícias"
      hideHeading
      min={PORTAL_LIST_MIN.news}
      max={PORTAL_LIST_MAX.news}
      homeCount={PORTAL_HOME_COUNTS.news}
      seeAllLabel={editor.content!.headings.news.action}
      noun={{ one: 'notícia', many: 'notícias', feminine: true }}
      addLabel="Adicionar notícia"
      itemTitle={(item) => item.title}
      itemSubtitle={(item) => item.date}
      itemImage={(item) => item.image}
      renderBody={(_, index) => {
        const at = (field: string) => `news.${index}.${field}`;
        return (
          <div className={handles.portalEditorGrid}>
            {f.full(f.text(at('title'), 'Título', PORTAL_TEXT.title))}
            {f.text(at('date'), 'Data', PORTAL_TEXT.short, {
              hint: 'Texto de exibição. Ex.: 01/12/2026',
            })}
            {f.image(at('image'), 'Imagem', 'square')}
            {f.full(
              f.text(at('copy'), 'Texto', PORTAL_TEXT.copy, { multiline: true })
            )}
          </div>
        );
      }}
    />
  );
};

export default NoticiasFields;
