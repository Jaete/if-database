'use client';

import type { IPortalSocial } from '@/db/portal/portal';
import {
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { portalFieldId } from '../../paths';
import LinesField from '../../../LinesField';
import ListEditor from '../../../ListEditor';
import SocialGlyph from '../../../SocialGlyph';
import { useListSection } from '../../useListSection';
import { useSectionFields } from '../../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Rodapé e redes: imagem, citação, título das redes e a lista de redes. */
const RodapeFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalSocial>(
    editor,
    'socials',
    'social',
    () => ({ name: '', icon: '◇', href: '' })
  );
  const { footer } = editor.content!;

  return (
    <>
      <div className={handles.portalEditorCard}>
        <div className={handles.portalEditorGrid}>
          {f.full(f.image('footer.image', 'Imagem do rodapé', 'wide'))}
          {f.full(
            <LinesField
              id={portalFieldId('footer.quote')}
              label="Citação"
              values={footer.quote}
              min={PORTAL_LIST_MIN.footerQuote}
              max={PORTAL_LIST_MAX.footerQuote}
              maxLength={PORTAL_TEXT.heroLine}
              addLabel="Adicionar linha"
              lineLabel={(index) => `Linha ${index + 1}`}
              lineError={(index) => editor.errorOf(`footer.quote.${index}`)}
              error={editor.errorOf('footer.quote')}
              onChange={(next) => editor.edit('footer.quote', next)}
            />
          )}
          {f.full(
            f.text(
              'footer.communityTitle',
              'Título das redes',
              PORTAL_TEXT.title
            )
          )}
        </div>
      </div>
      <ListEditor<IPortalSocial>
        {...list}
        id="portal-socials"
        heading="Redes"
        max={PORTAL_LIST_MAX.socials}
        noun={{ one: 'rede', many: 'redes', feminine: true }}
        addLabel="Adicionar rede"
        itemTitle={(item) => item.name}
        itemSubtitle={(item) => item.href ?? 'Ainda não cadastrada'}
        itemGlyph={(item) => <SocialGlyph icon={item.icon} />}
        renderBody={(_, index) => {
          const at = (field: string) => `socials.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.text(at('name'), 'Nome', PORTAL_TEXT.short)}
              {f.symbol(at('icon'), 'Ícone', { brands: true })}
              {f.full(f.link(at('href'), 'Link', { nullable: true }))}
            </div>
          );
        }}
      />
    </>
  );
};

export default RodapeFields;
