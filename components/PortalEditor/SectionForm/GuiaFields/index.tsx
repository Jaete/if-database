'use client';

import type { IPortalStep } from '@/db/portal/portal';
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

/** Guia do jogador: os passos ao lado do hero. */
const GuiaFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalStep>(editor, 'steps', 'step', () => ({
    symbol: '◇',
    title: '',
    subtitle: '',
    copy: '',
    action: { label: '', href: '' },
    image: '',
  }));

  return (
    <ListEditor<IPortalStep>
      {...list}
      id="portal-steps"
      heading="Passos"
      hideHeading
      min={PORTAL_LIST_MIN.steps}
      max={PORTAL_LIST_MAX.steps}
      homeCount={PORTAL_HOME_COUNTS.steps}
      noun={{ one: 'passo', many: 'passos' }}
      addLabel="Adicionar passo"
      itemTitle={(item) => item.title}
      itemSubtitle={(item) => item.subtitle}
      itemImage={(item) => item.image}
      renderBody={(_, index) => {
        const at = (field: string) => `steps.${index}.${field}`;
        return (
          <div className={handles.portalEditorGrid}>
            {f.text(at('title'), 'Título', PORTAL_TEXT.title)}
            {f.symbol(at('symbol'))}
            {f.full(f.text(at('subtitle'), 'Subtítulo', PORTAL_TEXT.subtitle))}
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
  );
};

export default GuiaFields;
