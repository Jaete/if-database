'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import { PORTAL_SECTIONS, sectionById, type PortalScreenId } from '../sections';
import Editors from '../Editors';
import History from '../History';
import AventurasFields from './AventurasFields';
import DialogosFields from './DialogosFields';
import EventosFields from './EventosFields';
import GuiaFields from './GuiaFields';
import MapaFields from './MapaFields';
import MenuFields from './MenuFields';
import NoticiasFields from './NoticiasFields';
import PersonagensFields from './PersonagensFields';
import PostagensFields from './PostagensFields';
import RegioesFields from './RegioesFields';
import RodapeFields from './RodapeFields';
import TitulosFields from './TitulosFields';
import TopoFields from './TopoFields';
import SectionFormHandles from './handles';

interface IProps {
  editor: PortalEditorApi;
}

const GROUP_KICKER = {
  top: 'Fixo no topo',
  end: 'Fixo no fim',
  all: 'Em toda a página',
} as const;

/**
 * Despachante: um formulário por seção (`<Nome>Fields`), mais as duas telas
 * fora do índice de conteúdo (Histórico e Editores). Uma seção nova entra em
 * `sections.ts` e ganha o seu `case` neste `switch`.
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

  const section = sectionById(screen);
  const homeIndex = PORTAL_SECTIONS.filter((s) => s.group === 'home').indexOf(
    section
  );
  const kicker =
    section.group === 'home'
      ? `Bloco ${homeIndex + 1} da home`
      : GROUP_KICKER[section.group];

  let body: React.ReactNode;
  switch (section.id) {
    case 'topo':
      body = <TopoFields editor={editor} />;
      break;
    case 'menu':
      body = <MenuFields editor={editor} />;
      break;
    case 'mapa':
      body = <MapaFields editor={editor} />;
      break;
    case 'dialogos':
      body = <DialogosFields editor={editor} />;
      break;
    case 'guia':
      body = <GuiaFields editor={editor} />;
      break;
    case 'regioes':
      body = <RegioesFields editor={editor} />;
      break;
    case 'aventuras':
      body = <AventurasFields editor={editor} />;
      break;
    case 'noticias':
      body = <NoticiasFields editor={editor} />;
      break;
    case 'personagens':
      body = <PersonagensFields editor={editor} />;
      break;
    case 'eventos':
      body = <EventosFields editor={editor} />;
      break;
    case 'postagens':
      body = <PostagensFields editor={editor} />;
      break;
    case 'rodape':
      body = <RodapeFields editor={editor} />;
      break;
    case 'titulos':
      body = <TitulosFields editor={editor} />;
      break;
  }

  return (
    <div className={handles.portalEditorSection}>
      <header className={handles.portalEditorSectionHead}>
        <span className={handles.portalEditorSectionKicker}>{kicker}</span>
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
