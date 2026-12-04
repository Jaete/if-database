'use client';

import { useState } from 'react';
import Link from 'next/link';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IPortalState } from '@/services/portal.service';
import { usePortalEditor, type PortalAccess } from './usePortalEditor';
import { blockIdOfScreen, screenName } from './sections';
import { diffPortal } from './labels';
import { formatValue, joinNames } from './format';
import BottomSheet from '../BottomSheet';
import ConfirmModal from '../ConfirmModal';
import Modal from '../Modal';
import PageState from '../PageState';
import PortalEditorSkeleton from '../PortalEditorSkeleton';
import {
  AlertIcon,
  ArrowLeftIcon,
  ChevronDownIcon,
  HistoryIcon,
  LockIcon,
  TrashIcon,
  UsersIcon,
} from '../Icons';
import BlockPicker from './BlockPicker';
import BlockView from './BlockView';
import ConflictAlert from './ConflictAlert';
import HomeOverview from './HomeOverview';
import HomeTree from './HomeTree';
import ItemDrawer from './ItemDrawer';
import MoveDialog from './MoveDialog';
import PreviewFrame from './PreviewFrame';
import PublishBar from './PublishBar';
import SectionForm from './SectionForm';
import Toast from './Toast';
import ValidationAlert from './ValidationAlert';
import ViewSwitch from './ViewSwitch';
import PortalEditorHandles from './handles';
import '@/styles/components/portalEditor.scss';

interface IProps {
  /** Vem do servidor só para quem pode editar; `null` nos demais casos. */
  initialState: IPortalState | null;
  initialIsOwner: boolean;
  access: PortalAccess;
}

const MAX_DIFF_ROWS = 30;

/** Painel de edição do portal: índice, formulário, prévia e barra de publicação. */
const PortalEditor = ({ initialState, initialIsOwner, access }: IProps) => {
  const handles = useCssHandles(PortalEditorHandles);
  const editor = usePortalEditor({ initialState, initialIsOwner, access });
  const { phase, content, dialog } = editor;
  // The picker (a fixed slot, or free) and "Mover para…" open from several
  // places (tree, cards, overview), so they live here.
  const [picker, setPicker] = useState<{
    slot: { rowId: string; side: 0 | 1 } | null;
  } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const openPicker = (slot?: { rowId: string; side: 0 | 1 }) =>
    setPicker({ slot: slot ?? null });

  const button = (variant: 'primary' | 'secondary' | 'ghost' | 'danger') =>
    `${handles.portalEditorButton} ${applyModifiers(handles.portalEditorButton, variant)}`;

  if (phase === 'loading') return <PortalEditorSkeleton />;

  if (phase !== 'ready' || !content) {
    const denied = phase === 'denied';
    const anonymous = phase === 'anonymous';
    return (
      <div className={handles.portalEditor}>
        <PageState
          icon={denied || anonymous ? <LockIcon /> : <AlertIcon />}
          tone={denied || anonymous ? 'neutral' : 'error'}
          title={
            anonymous
              ? 'Entre para editar o portal'
              : denied
                ? 'Você não tem acesso ao editor do portal'
                : 'Não foi possível carregar o portal'
          }
          text={
            anonymous
              ? 'O editor do portal é só para a staff. Entre com a sua conta.'
              : denied
                ? 'Quem pode editar é escolhido pelos donos do portal. Se acha que deveria ter, fale com eles.'
                : 'Confira a conexão e tente de novo. Nenhum rascunho foi perdido.'
          }
        >
          {denied || anonymous ? (
            <Link href="/" className={button('secondary')}>
              <ArrowLeftIcon />
              Voltar ao início
            </Link>
          ) : (
            <button
              type="button"
              className={button('secondary')}
              onClick={editor.retry}
            >
              Tentar de novo
            </button>
          )}
        </PageState>
      </div>
    );
  }

  const fromPublished = editor.changedFromPublishedNames;
  const unsaved = editor.unsavedSections;
  const theirs = editor.conflict?.draftUpdatedBy ?? 'outra pessoa';
  const sectionName = screenName(editor.screen, content);
  const sectionErrors = editor.visibleErrors.length;
  const blockId = blockIdOfScreen(editor.screen);
  const isForm = editor.screen !== 'historico' && editor.screen !== 'editores';

  const confirm = {
    save: {
      title: 'Salvar rascunho?',
      message: `O rascunho fica visível para os outros editores. A home do fórum não muda até alguém publicar. Seções alteradas: ${joinNames(unsaved)}.`,
      confirmLabel: 'Salvar rascunho',
      variant: 'primary' as const,
    },
    publish: {
      title: 'Publicar na home?',
      message: `A home do fórum passa a mostrar esta versão agora, para todos os visitantes. Muda em: ${joinNames(fromPublished)}.${editor.dirty ? ' As alterações ainda não salvas entram junto.' : ''}`,
      confirmLabel: 'Publicar agora',
      variant: 'primary' as const,
    },
    discard: {
      title: 'Descartar rascunho?',
      message: `O formulário volta para a versão publicada. As mudanças em ${joinNames(fromPublished.length ? fromPublished : unsaved)} somem para todos os editores. Não dá para desfazer.`,
      confirmLabel: 'Descartar rascunho',
      variant: 'danger' as const,
    },
    reload: {
      title: `Recarregar a versão de ${theirs}?`,
      message: `O formulário passa a mostrar o rascunho que ${theirs} salvou. Suas alterações não salvas em ${joinNames(unsaved)} são perdidas.`,
      confirmLabel: 'Recarregar',
      variant: 'primary' as const,
    },
    overwrite: {
      title: 'Salvar a minha por cima?',
      message: `O rascunho de ${theirs} é substituído pelo seu formulário. Não dá para desfazer.`,
      confirmLabel: 'Salvar por cima',
      variant: 'danger' as const,
    },
  };
  const confirming = dialog && dialog !== 'diff' ? confirm[dialog] : null;

  const diffRows = editor.conflict
    ? diffPortal(editor.conflict.draft, content)
    : [];

  const sheetItem = (
    key: string,
    icon: React.ReactNode,
    label: string,
    onClick: () => void
  ) => (
    <button
      key={key}
      type="button"
      className={handles.portalEditorSheetItem}
      onClick={onClick}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );

  const showPreview = isForm && editor.view === 'preview';

  const bar = <PublishBar editor={editor} />;
  const initial = (editor.user?.username ?? '?').charAt(0).toUpperCase();

  return (
    <div className={handles.portalEditor}>
      <header className={handles.portalEditorHead}>
        <div>
          <h1 className={handles.portalEditorTitle}>Portal do fórum</h1>
          <p className={handles.portalEditorLead}>
            A home que aparece no fórum. Salvar guarda um rascunho; a home só
            muda ao publicar.
          </p>
        </div>
        {editor.user && (
          <span className={handles.portalEditorWho}>
            <i className={handles.portalEditorAvatar}>{initial}</i>
            <span>
              <b>{editor.user.username}</b> ·{' '}
              {editor.isOwner ? 'dono' : 'editor'}
            </span>
          </span>
        )}
      </header>

      {!editor.mobile && bar}
      <ConflictAlert editor={editor} />
      <ValidationAlert editor={editor} />

      {editor.mobile && (
        <div className={handles.portalEditorMobileTop}>
          <button
            type="button"
            className={handles.portalEditorSectionButton}
            aria-haspopup="dialog"
            onClick={() => editor.setSheet('nav')}
          >
            <span>
              <small className={handles.portalEditorSectionButtonLabel}>
                Seção
              </small>
              {isForm
                ? sectionName
                : editor.screen === 'historico'
                  ? 'Histórico'
                  : 'Editores'}
            </span>
            {sectionErrors > 0 && (
              <span className={handles.portalEditorBadge}>
                <AlertIcon />
                {sectionErrors}
              </span>
            )}
            <ChevronDownIcon />
          </button>
          {isForm && (
            <ViewSwitch view={editor.view} onChange={editor.setView} compact />
          )}
        </div>
      )}

      <div
        className={`${handles.portalEditorShell}${
          editor.drawer
            ? ` ${applyModifiers(handles.portalEditorShell, 'drawer')}`
            : ''
        }`}
      >
        {!editor.mobile && (
          <div className={handles.portalEditorSide}>
            <HomeTree
              editor={editor}
              variant="side"
              onAdd={openPicker}
              onMove={setMoving}
            />
          </div>
        )}
        <div className={handles.portalEditorCenter}>
          {showPreview ? (
            <PreviewFrame editor={editor} />
          ) : blockId !== null ? (
            <BlockView
              editor={editor}
              blockId={blockId}
              onMove={setMoving}
              onAdd={openPicker}
            />
          ) : editor.screen === 'organizar' ? (
            <HomeOverview editor={editor} onAdd={openPicker} />
          ) : (
            <SectionForm editor={editor} />
          )}
        </div>
        <ItemDrawer editor={editor} />
      </div>

      {editor.mobile && bar}

      <Toast editor={editor} />
      <p
        className={handles.portalEditorSrOnly}
        role="status"
        aria-live="polite"
      >
        {editor.announcement}
      </p>

      <BottomSheet
        isOpen={editor.sheet === 'nav'}
        onClose={() => editor.setSheet(null)}
        title="Seções"
      >
        <HomeTree
          editor={editor}
          variant="sheet"
          onAdd={(slot) => {
            editor.setSheet(null);
            openPicker(slot);
          }}
          onMove={(id) => {
            editor.setSheet(null);
            setMoving(id);
          }}
        />
      </BottomSheet>
      <BottomSheet
        isOpen={editor.sheet === 'more'}
        onClose={() => editor.setSheet(null)}
        title="Mais ações"
      >
        <div className={handles.portalEditorSheetList}>
          {editor.canDiscard &&
            sheetItem(
              'discard',
              <TrashIcon />,
              'Descartar rascunho',
              editor.requestDiscard
            )}
          {sheetItem('history', <HistoryIcon />, 'Histórico', () =>
            editor.selectScreen('historico')
          )}
          {editor.isOwner &&
            sheetItem('editors', <UsersIcon />, 'Editores', () =>
              editor.selectScreen('editores')
            )}
        </div>
      </BottomSheet>

      {picker && (
        <BlockPicker
          editor={editor}
          slot={picker.slot}
          onClose={() => setPicker(null)}
        />
      )}
      {moving !== null && (
        <MoveDialog
          editor={editor}
          blockId={moving}
          onClose={() => setMoving(null)}
        />
      )}
      {editor.removal && (
        <ConfirmModal
          isOpen
          onClose={editor.cancelRemoval}
          onConfirm={editor.confirmRemoval}
          title={`Remover ${editor.removal.name}?`}
          message={`${editor.removal.links === 1 ? '1 link aponta' : `${editor.removal.links} links apontam`} para ${editor.removal.rowId ? 'os blocos desta linha' : 'este bloco'} e ${editor.removal.links === 1 ? 'ficará' : 'ficarão'} sem destino: será preciso corrigir antes de salvar. Dá para desfazer logo depois.`}
          confirmLabel={
            editor.removal.rowId ? 'Remover linha' : 'Remover bloco'
          }
        />
      )}

      {confirming && (
        <ConfirmModal
          isOpen
          onClose={() => editor.setDialog(null)}
          onConfirm={editor.confirmDialog}
          {...confirming}
        />
      )}

      {dialog === 'diff' && editor.conflict && (
        <Modal
          isOpen
          onClose={() => editor.setDialog(null)}
          title="O que mudou"
        >
          <div className={handles.portalEditorDiffWrap}>
            <p className={handles.portalEditorNote}>
              Rascunho de {theirs} comparado ao seu formulário.
            </p>
            <table className={handles.portalEditorDiff}>
              <thead>
                <tr>
                  <th scope="col">Campo</th>
                  <th scope="col">{theirs}</th>
                  <th scope="col">Você</th>
                </tr>
              </thead>
              <tbody>
                {diffRows.slice(0, MAX_DIFF_ROWS).map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td>{formatValue(row.theirs)}</td>
                    <td>{formatValue(row.mine)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {diffRows.length > MAX_DIFF_ROWS && (
              <p className={handles.portalEditorNote}>
                E mais {diffRows.length - MAX_DIFF_ROWS} campos.
              </p>
            )}
            {diffRows.length === 0 && (
              <p className={handles.portalEditorNote}>
                Os dois rascunhos têm o mesmo conteúdo.
              </p>
            )}
            <div className={handles.portalEditorDiffActions}>
              <button
                type="button"
                className={button('secondary')}
                onClick={() => editor.setDialog(null)}
              >
                Fechar
              </button>
              <button
                type="button"
                className={button('ghost')}
                onClick={() => editor.setDialog('overwrite')}
              >
                Salvar a minha por cima
              </button>
              <button
                type="button"
                className={button('primary')}
                onClick={() => editor.setDialog('reload')}
              >
                Recarregar a de {theirs}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default PortalEditor;
