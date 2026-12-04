'use client';

import type { IPortalStep } from '@/db/portal/portal';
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

/** Guia do jogador: os passos ao lado do hero. */
const GuiaFields = ({ editor, base }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalStep>(
    editor,
    `${base}.items`,
    'step',
    () => ({
      symbol: '◇',
      title: '',
      subtitle: '',
      copy: '',
      action: { label: '', href: '' },
      image: '',
    })
  );

  return (
    <>
      <HeadingFields
        editor={editor}
        base={base}
        title="Título acima do guia"
        label="Rótulo dos passos"
      />
      <ListEditor<IPortalStep>
        {...list}
        id={`${portalFieldId(base)}-list`}
        heading="Passos"
        hideHeading
        min={PORTAL_BLOCK_ITEMS.min}
        max={PORTAL_BLOCK_ITEMS.max}
        homeCount={PORTAL_HOME_COUNTS.steps}
        noun={{ one: 'passo', many: 'passos' }}
        addLabel="Adicionar passo"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => item.subtitle}
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `${base}.items.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.text(at('title'), 'Título', PORTAL_TEXT.title)}
              {f.symbol(at('symbol'))}
              {f.full(
                f.text(at('subtitle'), 'Subtítulo', PORTAL_TEXT.subtitle)
              )}
              {f.full(
                f.text(at('copy'), 'Texto do diálogo', PORTAL_TEXT.copy, {
                  multiline: true,
                })
              )}
              {f.image(at('image'), 'Imagem do card', 'portrait')}
              {f.focus(at('focusY'), 'Enquadramento vertical', at('image'))}
              {f.text(at('action.label'), 'Texto do botão', PORTAL_TEXT.label)}
              {f.link(at('action.href'), 'Link do botão')}
            </div>
          );
        }}
      />
    </>
  );
};

export default GuiaFields;
