'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import {
  sectionById,
  type PortalFixedId,
  type PortalScreenId,
} from '../sections';
import Editors from '../Editors';
import History from '../History';
import DialogosFields from './DialogosFields';
import MenuFields from './MenuFields';
import RodapeFields from './RodapeFields';
import TopoFields from './TopoFields';
import SectionFormHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

const GROUP_KICKER = {
  top: 'Fixo no topo',
  end: 'Fixo no fim',
} as const;

/**
 * Despachante das telas que ocupam o centro por inteiro: os formulários fixos
 * (topo, menu, diálogos, rodapé), o Histórico e os Editores. Os blocos têm
 * cartões no centro e o formulário na gaveta (`BlockFields`).
 */
const SectionForm = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const screen: PortalScreenId = editor.screen;

  if (screen === 'historico' || screen === 'editores') {
    const history = screen === 'historico';
    return (
      <div className={handles.portalEditorSection}>
        <header className={handles.portalEditorSectionHead}>
          <span className={handles.portalEditorSectionKicker}>
            {history ? 'Publicações' : 'Só para os donos'}
          </span>
          <h3
            id="portal-editor-section-title"
            className={handles.portalEditorSectionTitle}
            tabIndex={-1}
          >
            {history ? 'Histórico' : 'Editores do portal'}
          </h3>
          <p className={handles.portalEditorSectionText}>
            {history
              ? 'As últimas publicações. Restaurar copia a versão para o rascunho; a home só muda quando alguém publicar.'
              : 'Quem pode salvar rascunhos, publicar e restaurar o histórico. Editores comuns não veem esta área.'}
          </p>
        </header>
        {history ? <History editor={editor} /> : <Editors editor={editor} />}
      </div>
    );
  }

  const section = sectionById(screen as PortalFixedId);
  let body: React.ReactNode = null;
  switch (section.id) {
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
    <div className={handles.portalEditorSection}>
      <header className={handles.portalEditorSectionHead}>
        <span className={handles.portalEditorSectionKicker}>
          {GROUP_KICKER[section.group]}
        </span>
        <h3
          id="portal-editor-section-title"
          className={handles.portalEditorSectionTitle}
          tabIndex={-1}
        >
          {section.name}
        </h3>
        <p className={handles.portalEditorSectionText}>{section.description}</p>
      </header>
      {body}
    </div>
  );
};

export default SectionForm;
