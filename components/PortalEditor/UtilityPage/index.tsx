'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import Editors from '../Editors';
import History from '../History';
import SectionFormHandles from '../SectionForm/handles';

interface IProps {
  editor: PortalEditorApi;
  page: 'historico' | 'editores';
}

/** Histórico and Editores: pages of their own, outside the stack of sections. */
const UtilityPage = ({ editor, page }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const history = page === 'historico';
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
};

export default UtilityPage;
