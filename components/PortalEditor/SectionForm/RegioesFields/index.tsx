'use client';

import type { IPortalRegion } from '@/db/portal/portal';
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

/** Regiões: os cards de "Destaques do mundo". */
const RegioesFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalRegion>(
    editor,
    'regions',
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
    <ListEditor<IPortalRegion>
      {...list}
      id="portal-regions"
      heading="Regiões"
      hideHeading
      min={PORTAL_LIST_MIN.regions}
      max={PORTAL_LIST_MAX.regions}
      homeCount={PORTAL_HOME_COUNTS.regions}
      noun={{ one: 'região', many: 'regiões', feminine: true }}
      addLabel="Adicionar região"
      itemTitle={(item) => item.title}
      itemSubtitle={(item) => item.subtitle}
      itemImage={(item) => item.image}
      renderBody={(_, index) => {
        const at = (field: string) => `regions.${index}.${field}`;
        return (
          <div className={handles.portalEditorGrid}>
            {f.text(at('title'), 'Nome', PORTAL_TEXT.title)}
            {f.symbol(at('symbol'))}
            {f.full(f.text(at('subtitle'), 'Subtítulo', PORTAL_TEXT.subtitle))}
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
  );
};

export default RegioesFields;
