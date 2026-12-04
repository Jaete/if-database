'use client';

import type { IPortalRegion } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_BLOCK_ITEMS,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import ListEditor from '../../ListEditor';
import { portalFieldId } from '../paths';
import HeadingFields from '../HeadingFields';
import { useListSection } from '../useListSection';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../SectionForm/handles';

interface IProps {
  editor: PortalEditorApi;
  /** Path of the block: `rows.N.blocks.M`. */
  base: string;
}

/** Regiões: os cards de "Destaques do mundo". */
const RegioesFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalRegion>(
    editor,
    `${base}.items`,
    'region',
    () => ({
      symbol: '◇',
      title: '',
      subtitle: '',
      copy: '',
      image: '',
      tone: 'slate',
    })
  );

  return (
    <>
      <HeadingFields
        editor={editor}
        base={base}
        title="Título acima das regiões"
        label="Rótulo das regiões"
      />
      <ListEditor<IPortalRegion>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Regiões"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.regions}
        noun={{ one: 'região', many: 'regiões', feminine: true }}
        addLabel="Adicionar região"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => item.subtitle}
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.text(at('title'), 'Nome', PORTAL_TEXT.title)}
              {f.symbol(at('symbol'))}
              {f.full(
                f.text(at('subtitle'), 'Subtítulo', PORTAL_TEXT.subtitle)
              )}
              {f.full(
                f.text(at('copy'), 'Texto do diálogo', PORTAL_TEXT.copy, {
                  multiline: true,
                })
              )}
              {f.full(f.image(at('image'), 'Imagem', 'portrait'))}
              {f.full(f.tone(at('tone'), 'Tom do card'))}
            </div>
          );
        }}
      />
    </>
  );
};

export default RegioesFields;
