'use client';

import type { IPortalNews } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_BLOCK_ITEMS,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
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

/** Notícias: da mais nova para a mais antiga. */
const NoticiasFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalNews>(
    editor,
    `${base}.items`,
    'news',
    () => ({
      date: '',
      title: '',
      copy: '',
      image: '',
    })
  );

  return (
    <>
      <HeadingFields editor={editor} base={base} heading />
      <ListEditor<IPortalNews>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Notícias"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.news}
        seeAllLabel={
          (getIn(editor.content, `${base}.heading.action`) as string) ||
          undefined
        }
        noun={{ one: 'notícia', many: 'notícias', feminine: true }}
        addLabel="Adicionar notícia"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => item.date}
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.full(f.text(at('title'), 'Título', PORTAL_TEXT.title))}
              {f.text(at('date'), 'Data', PORTAL_TEXT.short, {
                hint: 'Texto de exibição. Ex.: 01/12/2026',
              })}
              {f.image(at('image'), 'Imagem', 'square')}
              {f.full(
                f.text(at('copy'), 'Texto', PORTAL_TEXT.copy, {
                  multiline: true,
                })
              )}
            </div>
          );
        }}
      />
    </>
  );
};

export default NoticiasFields;
