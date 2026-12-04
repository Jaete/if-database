'use client';

import { PORTAL_TEXT } from '@/lib/portalLimits';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { useSectionFields } from '../useSectionFields';
import SectionFormHandles from '../SectionForm/handles';

interface IProps {
  editor: PortalEditorApi;
  /** Path of the block (`rows.N.blocks.M`). */
  base: string;
  /** `heading`: icon, title, "Ver todas" and the title of its window. */
  heading?: boolean;
  /** The label shown in the dialogs (steps, regions, characters). */
  label?: string;
  /** The central title above the block (steps, regions). */
  title?: string;
}

/** Titles of a block: what used to live in the "Títulos das seções" screen. */
const HeadingFields = ({ editor, base, heading, label, title }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const f = useSectionFields(editor);

  return (
    <div className={handles.portalEditorCard}>
      <div className={handles.portalEditorGrid}>
        {title && f.text(`${base}.title`, title, PORTAL_TEXT.title)}
        {label && f.text(`${base}.label`, label, PORTAL_TEXT.label)}
        {heading && (
          <>
            {f.text(`${base}.heading.title`, 'Título', PORTAL_TEXT.title)}
            {f.symbol(`${base}.heading.icon`, 'Ícone')}
            {f.text(
              `${base}.heading.action`,
              'Botão “ver todas”',
              PORTAL_TEXT.label
            )}
            {f.text(
              `${base}.heading.indexTitle`,
              'Título da janela “ver todas”',
              PORTAL_TEXT.title
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default HeadingFields;
