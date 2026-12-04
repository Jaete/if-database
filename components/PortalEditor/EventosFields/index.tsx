'use client';

import type { IPortalEvent } from '@/db/portal/portal';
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

const MONTHS = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
] as const;

/** Eventos: os próximos, em ordem de data. */
const EventosFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalEvent>(
    editor,
    `${base}.items`,
    'event',
    () => ({
      day: '',
      month: 'JAN',
      title: '',
      subtitle: '',
      copy: '',
      image: '',
    })
  );

  return (
    <>
      <HeadingFields editor={editor} base={base} heading />
      <ListEditor<IPortalEvent>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Eventos"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.events}
        seeAllLabel={
          (getIn(editor.content, `${base}.heading.action`) as string) ||
          undefined
        }
        noun={{ one: 'evento', many: 'eventos' }}
        addLabel="Adicionar evento"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) =>
          `${item.day || '--'} ${item.month} · ${item.subtitle}`
        }
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.full(f.text(at('title'), 'Título', PORTAL_TEXT.title))}
              {f.text(at('day'), 'Dia', 8, { placeholder: '01' })}
              {f.select(at('month'), 'Mês', MONTHS)}
              {f.text(at('subtitle'), 'Tipo', PORTAL_TEXT.subtitle, {
                hint: 'Ex.: Evento global, Competição',
              })}
              {f.image(at('image'), 'Imagem', 'landscape')}
              {f.full(
                f.text(at('copy'), 'Texto do diálogo', PORTAL_TEXT.copy, {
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

export default EventosFields;
