'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton, { SkeletonStatus } from '../Skeleton';
import PortalEditorHandles from '../PortalEditor/handles';
import PublishBarHandles from '../PortalEditor/PublishBar/handles';
import HomeTreeHandles from '../PortalEditor/HomeTree/handles';
import SectionFormHandles from '../PortalEditor/SectionForm/handles';
import '@/styles/components/portalEditor.scss';

// Texto representativo: a caixa é a da fonte real, então a troca pelo conteúdo
// não desloca nada.
const GHOST_LINKS = [
  'Topo e hero',
  'Menu',
  'Diálogos do menu',
  'Guia do jogador',
  'Regiões',
  'Aventuras',
  'Notícias',
  'Personagens',
  'Eventos',
  'Postagens',
  'Mapa',
  'Rodapé e redes',
];

/** Esqueleto do painel do portal: cabeçalho, barra, índice e o início da seção. */
const PortalEditorSkeleton = () => {
  const shell = useCssHandles(PortalEditorHandles);
  const bar = useCssHandles(PublishBarHandles);
  const tree = useCssHandles(HomeTreeHandles);
  const form = useCssHandles(SectionFormHandles);

  return (
    <div className={shell.portalEditor} aria-busy="true">
      <SkeletonStatus>Carregando o editor do portal…</SkeletonStatus>
      <header className={shell.portalEditorHead}>
        <div>
          <h1 className={shell.portalEditorTitle}>
            <Skeleton>Portal do fórum</Skeleton>
          </h1>
          <p className={shell.portalEditorLead}>
            <Skeleton>A home que aparece no fórum.</Skeleton>
          </p>
        </div>
      </header>
      <div className={bar.portalEditorBar}>
        <div className={bar.portalEditorStatus}>
          <span className={bar.portalEditorStatusIcon} />
          <span>
            <b className={bar.portalEditorStatusTitle}>
              <Skeleton>Alterações não salvas</Skeleton>
            </b>
            <span className={bar.portalEditorStatusText}>
              <Skeleton>
                Em Aventuras e Notícias. Ainda só neste navegador.
              </Skeleton>
            </span>
          </span>
        </div>
      </div>
      <div className={shell.portalEditorShell}>
        <div className={shell.portalEditorSide}>
          <div className={tree.portalEditorTree}>
            {GHOST_LINKS.map((label) => (
              <span key={label} className={tree.portalEditorTreeItem}>
                <span className={tree.portalEditorTreeGrip} />
                <span className={tree.portalEditorTreeIcon} />
                <span className={tree.portalEditorTreeName}>
                  <Skeleton>{label}</Skeleton>
                </span>
              </span>
            ))}
          </div>
        </div>
        <div className={shell.portalEditorCenter}>
          <div className={form.portalEditorSection}>
            <header className={form.portalEditorSectionHead}>
              <span className={form.portalEditorSectionKicker}>
                <Skeleton>Bloco 3 da home</Skeleton>
              </span>
              <h3 className={form.portalEditorSectionTitle}>
                <Skeleton>Aventuras</Skeleton>
              </h3>
              <p className={form.portalEditorSectionText}>
                <Skeleton>Mural de aventuras em destaque.</Skeleton>
              </p>
            </header>
            <div className={form.portalEditorCard}>
              <Skeleton>
                Uma linha de campo que ainda não chegou, com tamanho parecido
                com o real e mais um pouco
              </Skeleton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PortalEditorSkeleton;
