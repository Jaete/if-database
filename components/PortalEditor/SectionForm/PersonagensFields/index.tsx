'use client';

import type { IPortalCharacter } from '@/db/portal/portal';
import {
  PORTAL_HOME_COUNTS,
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
} from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { InfoIcon } from '../../../Icons';
import ListEditor from '../../../ListEditor';
import { useListSection } from '../useListSection';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

/** Personagens: os em foco, escolhidos à mão. */
const PersonagensFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);
  const list = useListSection<IPortalCharacter>(
    editor,
    'characters',
    'char',
    () => ({ symbol: '◇', title: '', role: '', copy: '', image: '' })
  );

  return (
    <>
      <p className={handles.portalEditorFuture}>
        <InfoIcon />
        <span>
          <b>Por enquanto, a lista é manual.</b> No futuro, os personagens
          poderão vir sozinhos das fichas dos jogadores.
        </span>
      </p>
      <ListEditor<IPortalCharacter>
        {...list}
        id="portal-characters"
        heading="Personagens"
        hideHeading
        min={PORTAL_LIST_MIN.characters}
        max={PORTAL_LIST_MAX.characters}
        homeCount={PORTAL_HOME_COUNTS.characters}
        seeAllLabel={editor.content!.headings.roster.action}
        noun={{ one: 'personagem', many: 'personagens' }}
        addLabel="Adicionar personagem"
        itemTitle={(item) => item.title}
        itemSubtitle={(item) => item.role}
        itemImage={(item) => item.image}
        renderBody={(_, index) => {
          const at = (field: string) => `characters.${index}.${field}`;
          return (
            <div className={handles.portalEditorGrid}>
              {f.text(at('title'), 'Nome', PORTAL_TEXT.title)}
              {f.symbol(at('symbol'))}
              {f.full(f.text(at('role'), 'Papel', PORTAL_TEXT.subtitle))}
              {f.full(
                f.text(at('copy'), 'Texto do diálogo', PORTAL_TEXT.copy, {
                  multiline: true,
                })
              )}
              {f.full(f.image(at('image'), 'Retrato', 'portrait'))}
              {f.full(f.tone(at('tone'), 'Tom do card', { auto: true }))}
            </div>
          );
        }}
      />
    </>
  );
};

export default PersonagensFields;
