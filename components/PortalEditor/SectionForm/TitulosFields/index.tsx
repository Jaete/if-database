'use client';

import { PORTAL_INDEX_KEYS, PORTAL_TEXT } from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../../usePortalEditor';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../handles';

interface IProps {
  editor: PortalEditorApi;
}

const HEADING_NAMES = {
  quests: 'Aventuras',
  news: 'Notícias',
  roster: 'Personagens',
  agenda: 'Eventos',
  topics: 'Postagens',
} as const;

/** Títulos das seções: o que aparece em vários blocos da home. */
const TitulosFields = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);

  const group = (id: string, title: string, fields: React.ReactNode) => (
    <div
      key={id}
      className={handles.portalEditorGroup}
      role="group"
      aria-labelledby={id}
    >
      <h4 className={handles.portalEditorGroupTitle} id={id}>
        {title}
      </h4>
      <div className={handles.portalEditorGrid}>{fields}</div>
    </div>
  );

  return (
    <div className={handles.portalEditorCard}>
      <div className={handles.portalEditorGroups}>
        {group(
          'portal-titles-central',
          'Títulos centrais',
          <>
            {f.text('journeyTitle', 'Acima do guia', PORTAL_TEXT.title)}
            {f.text('worldTitle', 'Acima das regiões', PORTAL_TEXT.title)}
          </>
        )}
        {group(
          'portal-titles-labels',
          'Rótulos nos diálogos',
          <>
            {f.text('labels.steps', 'Passos', PORTAL_TEXT.label)}
            {f.text('labels.regions', 'Regiões', PORTAL_TEXT.label)}
            {f.text('labels.characters', 'Personagens', PORTAL_TEXT.label)}
          </>
        )}
        {PORTAL_INDEX_KEYS.map((key) =>
          group(
            `portal-titles-${key}`,
            HEADING_NAMES[key],
            <>
              {f.text(`headings.${key}.title`, 'Título', PORTAL_TEXT.title)}
              {f.symbol(`headings.${key}.icon`, 'Ícone')}
              {f.text(
                `headings.${key}.action`,
                'Botão “ver todas”',
                PORTAL_TEXT.label
              )}
              {f.text(
                `headings.${key}.indexTitle`,
                'Título da janela “ver todas”',
                PORTAL_TEXT.title
              )}
            </>
          )
        )}
      </div>
    </div>
  );
};

export default TitulosFields;
