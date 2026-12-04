'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { PortalEditorApi } from '../usePortalEditor';
import {
  PORTAL_BLOCK_DEFS,
  blockIdOfScreen,
  blockNames,
  sectionById,
  type PortalFixedId,
  type PortalScreenId,
} from '../sections';
import * as rowOps from '../rows';
import type { PortalBlockType } from '@/db/portal/portal';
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
import OrganizarFields from './OrganizarFields';
import RegioesFields from './RegioesFields';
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

/** The form of a block, by type; `base` is its path (`rows.N.blocks.M`). */
const renderBlock = (
  type: PortalBlockType,
  editor: PortalEditorApi,
  base: string
) => {
  switch (type) {
    case 'steps':
      return <GuiaFields editor={editor} base={base} />;
    case 'regions':
      return <RegioesFields editor={editor} base={base} />;
    case 'quests':
      return <AventurasFields editor={editor} base={base} />;
    case 'news':
      return <NoticiasFields editor={editor} base={base} />;
    case 'characters':
      return <PersonagensFields editor={editor} base={base} />;
    case 'events':
      return <EventosFields editor={editor} base={base} />;
    case 'topics':
      return <PostagensFields editor={editor} base={base} />;
    case 'map':
      return <MapaFields editor={editor} base={base} />;
  }
};

/**
 * Despachante: os formulários fixos (topo, menu, diálogos, rodapé), um
 * `<Nome>Fields` por tipo de bloco (recebe o caminho `base` do bloco) e as duas
 * telas fora do índice de conteúdo (Histórico e Editores).
 */
const SectionForm = ({ editor }: IProps) => {
  const handles = useCssHandles(SectionFormHandles);
  const screen: PortalScreenId = editor.screen;
  const content = editor.content!;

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

  let kicker: string;
  let name: string;
  let description: string;
  let body: React.ReactNode;

  const blockId = blockIdOfScreen(screen);
  if (blockId !== null) {
    const at = rowOps.locate(content.rows, blockId);
    const block = at ? content.rows[at.row].blocks[at.side] : null;
    if (!at || !block) return null;
    const base = `rows.${at.row}.blocks.${at.side}`;
    const def = PORTAL_BLOCK_DEFS[block.type];
    name = blockNames(content).get(block.id) ?? def.name;
    description = def.description;
    kicker = `Linha ${at.row + 1} · ${
      content.rows[at.row].kind === 'pair'
        ? at.side === 0
          ? 'esquerda'
          : 'direita'
        : 'linha única'
    }`;
    body = renderBlock(block.type, editor, base);
  } else if (screen === 'organizar') {
    kicker = 'Home';
    name = 'Organizar a home';
    description =
      'As linhas da home, de cima para baixo. Uma linha única tem um bloco; uma dupla tem dois, lado a lado.';
    body = <OrganizarFields editor={editor} />;
  } else {
    const section = sectionById(screen as PortalFixedId);
    kicker = GROUP_KICKER[section.group];
    name = section.name;
    description = section.description;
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
          {name}
        </h3>
        <p className={handles.portalEditorSectionText}>{description}</p>
      </header>
      {body}
    </div>
  );
};

export default SectionForm;
