'use client';

import type { IPortalQuest } from '@/db/portal/portal';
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

/** Aventuras: o mural em destaque. */
const AventurasFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalQuest>(
    editor,
    `${base}.items`,
    'quest',
    () => ({
      symbol: '⚔',
      title: '',
      status: '',
      copy: '',
      preview: '',
      image: '',
    })
  );

  return (
    <>
      <HeadingFields editor={editor} base={base} heading />
      <ListEditor<IPortalQuest>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Aventuras"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.quests}
        seeAllLabel={
          (getIn(editor.content, `${base}.heading.action`) as string) ||
          undefined
        }
        noun={{ one: 'aventura', many: 'aventuras', feminine: true }}
        addLabel="Adicionar aventura"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => item.status}
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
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
    </>
  );
};

export default AventurasFields;
