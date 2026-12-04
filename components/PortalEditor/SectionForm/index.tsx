'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { sectionById, type PortalFixedId } from '../sections';
import { sectionDomId, sectionTitleDomId } from '../sectionDom';
import { AlertIcon, ChevronDownIcon } from '../../Icons';
import PortalEditorHandles from '../handles';
import DialogosFields from './DialogosFields';
import MenuFields from './MenuFields';
import RodapeFields from './RodapeFields';
import TopoFields from './TopoFields';
import SectionFormHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
  sectionId: PortalFixedId;
}

/**
 * A fixed section of the home (topo, menu, rodapé, diálogos) as a collapsible
 * panel of the stack. Open by default; scrolling to it (or to an error inside
 * it) opens it again.
 */
const SectionForm = ({ editor, sectionId }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const section = sectionById(sectionId);
  const errors = editor.errorsBySection.get(sectionId) ?? 0;
  const flashing = editor.flash === sectionId;

  let body: React.ReactNode = null;
  switch (sectionId) {
    case 'topo':
      body = <TopoFields editor={editor} />;
      break;
    case 'menu':
      body = <MenuFields editor={editor} />;
      break;
    case 'dialogos':
      body = <DialogosFields editor={editor} />;
      break;
    case 'rodape':
      body = <RodapeFields editor={editor} />;
      break;
  }

  return (
    <details
      id={sectionDomId(sectionId)}
      data-section={sectionId}
      className={`${handles.portalEditorPanel}${
        flashing ? ` ${applyModifiers(handles.portalEditorPanel, 'flash')}` : ''
      }`}
      open
    >
      <summary className={handles.portalEditorPanelSummary}>
        <span className={handles.portalEditorPanelHead}>
          <h3
            id={sectionTitleDomId(sectionId)}
            className={handles.portalEditorSectionTitle}
            tabIndex={-1}
          >
            {section.name}
          </h3>
          <span className={handles.portalEditorSectionText}>
            {section.description}
          </span>
        </span>
        {errors > 0 && (
          <span className={shared.portalEditorBadge}>
            <AlertIcon />
            {errors}
            <span className={shared.portalEditorSrOnly}>
              {errors === 1 ? ' erro' : ' erros'}
            </span>
          </span>
        )}
        <ChevronDownIcon
          className={handles.portalEditorPanelChevron}
          aria-hidden="true"
        />
      </summary>
      <div className={handles.portalEditorPanelBody}>{body}</div>
    </details>
  );
};

export default SectionForm;
