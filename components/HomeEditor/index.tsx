'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { HomePlateKey, IPoint } from '@/db/home/home';
import type { IHomeState } from '@/services/homeContent.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  HOME_DEFAULTS,
  HOME_PLATE_KEYS,
  HOME_PLATE_LIMITS,
} from '@/lib/homeContent';
import { isNavGroup, navEntriesFor, type INavFlags } from '@/lib/navEntries';
import { useHomeEditor, type HomeAccess } from './useHomeEditor';
import Bar from './Bar';
import CoordinateField from './CoordinateField';
import ImagePanel from './ImagePanel';
import Stage from './Stage';
import ConfirmModal from '../ConfirmModal';
import PageState from '../PageState';
import PortalEditorSkeleton from '../PortalEditorSkeleton';
import Segmented from '../Segmented';
import { AlertIcon, ArrowLeftIcon, LockIcon } from '../Icons';
import PortalEditorHandles from '../PortalEditor/handles';
import HomeEditorHandles from './handles';
import '@/styles/components/portalEditor.scss';
import '@/styles/components/homeEditor.scss';

interface IProps {
  /** Comes from the server only for editors; null otherwise. */
  initialState: IHomeState | null;
  access: HomeAccess;
}

const WIDTHS = [
  { value: '1280', label: 'Computador' },
  { value: '1024', label: 'Notebook' },
  { value: '1920', label: 'Tela grande' },
  { value: '400', label: 'Celular' },
];

const TIPS = [
  { value: 'down', label: 'Para baixo' },
  { value: 'up', label: 'Para cima' },
];

const ROLES: readonly { value: string; label: string; flags: INavFlags }[] = [
  { value: 'player', label: 'Jogador', flags: {} },
  {
    value: 'editor',
    label: 'Editor do portal',
    flags: { canEditPortal: true },
  },
  {
    value: 'admin',
    label: 'Administrador',
    flags: {
      canEditPortal: true,
      canManageAdventures: true,
      canSeeLinkedAccounts: true,
      canManageMedals: true,
    },
  },
];

const groupsFor = (flags: INavFlags) => navEntriesFor(flags).filter(isNavGroup);

// Every group, to name the positions of plates the previewed role cannot see.
const ALL_GROUPS = groupsFor(ROLES[ROLES.length - 1].flags);

/** Editor of the home screen: plate positions and background art. */
const HomeEditor = ({ initialState, access }: IProps) => {
  const handles = useCssHandles(HomeEditorHandles);
  const shared = useCssHandles(PortalEditorHandles);
  const editor = useHomeEditor({ initialState, access });
  const { form, dialog, update } = editor;
  const [width, setWidth] = useState('1280');
  const [role, setRole] = useState('admin');

  const groups = useMemo(
    () => groupsFor(ROLES.find((item) => item.value === role)?.flags ?? {}),
    [role]
  );

  const button = `${shared.portalEditorButton} ${applyModifiers(shared.portalEditorButton, 'secondary')}`;

  if (!editor.allowed || !form) {
    if (editor.allowed && !editor.loadFailed) return <PortalEditorSkeleton />;
    const failed = editor.allowed;
    return (
      <div className={shared.portalEditor}>
        <PageState
          icon={failed ? <AlertIcon /> : <LockIcon />}
          tone={failed ? 'error' : 'neutral'}
          title={
            failed
              ? 'Não foi possível carregar a tela inicial'
              : access === 'anonymous' && !editor.user
                ? 'Entre para editar a tela inicial'
                : 'Você não tem acesso a este editor'
          }
          text={
            failed
              ? 'Confira a conexão e tente de novo.'
              : 'Quem edita a tela inicial são os editores do portal.'
          }
        >
          {failed ? (
            <button type="button" className={button} onClick={editor.retry}>
              Tentar de novo
            </button>
          ) : (
            <Link href="/" className={button}>
              <ArrowLeftIcon />
              Voltar ao início
            </Link>
          )}
        </PageState>
      </div>
    );
  }

  const movePlate = (key: HomePlateKey, point: IPoint) =>
    update((current) => ({
      ...current,
      // Merged: a move must keep the side the tip points to.
      plates: {
        ...current.plates,
        [key]: { ...current.plates[key], ...point },
      },
    }));

  const setTip = (key: HomePlateKey, tip: string) =>
    update((current) => {
      const { x, y } = current.plates[key];
      return {
        ...current,
        plates: {
          ...current.plates,
          [key]: tip === 'up' ? { x, y, tip } : { x, y },
        },
      };
    });

  const theirs = editor.conflict?.draftUpdatedBy ?? 'outra pessoa';
  const confirm = {
    publish: {
      title: 'Publicar a tela inicial?',
      message:
        'Todos passam a ver esta versão agora. Alterações ainda não salvas entram junto.',
      confirmLabel: 'Publicar agora',
      variant: 'primary' as const,
      action: editor.publish,
    },
    discard: {
      title: 'Descartar rascunho?',
      message:
        'A tela volta para a versão publicada, para todos os editores. Não dá para desfazer.',
      confirmLabel: 'Descartar rascunho',
      variant: 'danger' as const,
      action: editor.discard,
    },
    reload: {
      title: `Recarregar a versão de ${theirs}?`,
      message: 'Suas alterações não salvas são perdidas.',
      confirmLabel: 'Recarregar',
      variant: 'primary' as const,
      action: editor.reload,
    },
    overwrite: {
      title: 'Salvar a minha por cima?',
      message: `O rascunho de ${theirs} é substituído pelo seu. Não dá para desfazer.`,
      confirmLabel: 'Salvar por cima',
      variant: 'danger' as const,
      action: editor.overwrite,
    },
    positions: {
      title: 'Restaurar posições padrão?',
      message:
        'As placas voltam para os lugares originais. Nada é salvo até você salvar.',
      confirmLabel: 'Restaurar',
      variant: 'primary' as const,
      action: () =>
        update((current) => ({ ...current, plates: HOME_DEFAULTS.plates })),
    },
  };
  const confirming = dialog ? confirm[dialog] : null;

  return (
    <div className={`${shared.portalEditor} ${handles.homeEditor}`}>
      <header className={shared.portalEditorHead}>
        <div>
          <h1 className={shared.portalEditorTitle}>Tela inicial</h1>
          <p className={shared.portalEditorLead}>
            Arraste as placas sobre a pintura e troque a imagem. Salvar guarda
            um rascunho; a tela só muda ao publicar.
          </p>
        </div>
        {editor.user && (
          <span className={shared.portalEditorWho}>
            <i className={shared.portalEditorAvatar}>
              {editor.user.username.charAt(0).toUpperCase()}
            </i>
            <b>{editor.user.username}</b>
          </span>
        )}
      </header>

      <Bar editor={editor} />

      <div className={handles.homeEditorToolbar}>
        <div className={handles.homeEditorControl}>
          <span aria-hidden="true">Largura da prévia</span>
          <Segmented
            label="Largura da prévia"
            value={width}
            options={WIDTHS}
            onChange={setWidth}
          />
        </div>
        <div className={handles.homeEditorControl}>
          <span aria-hidden="true">Ver como</span>
          <Segmented
            label="Ver como"
            value={role}
            options={ROLES}
            onChange={setRole}
          />
        </div>
      </div>

      <Stage
        content={form}
        groups={groups}
        width={Number(width)}
        onMove={movePlate}
      />

      <div className={handles.homeEditorPanels}>
        <section className={handles.homeEditorPanel}>
          <h2 className={handles.homeEditorPanelTitle}>Imagem</h2>
          <ImagePanel
            background={form.background}
            onChange={(change) =>
              update((current) => ({
                ...current,
                background: change(current.background),
              }))
            }
          />
        </section>

        <section className={handles.homeEditorPanel}>
          <h2 className={handles.homeEditorPanelTitle}>Posição das placas</h2>
          <p className={shared.portalEditorNote}>
            Porcentagem da pintura: X da esquerda, Y do alto até a ponta do
            marcador. Perto da borda para onde o cartão cresce, a placa para
            antes de sair da imagem.
          </p>
          <ul className={handles.homeEditorPlates}>
            {HOME_PLATE_KEYS.map((key) => {
              const name =
                ALL_GROUPS.find((group) => group.key === key)?.label ?? key;
              return (
                <li key={key} className={handles.homeEditorPlateRow}>
                  <span>{name}</span>
                  {(['x', 'y'] as const).map((axis) => (
                    <CoordinateField
                      key={axis}
                      axis={axis === 'x' ? 'X' : 'Y'}
                      label={`${axis.toUpperCase()} de ${name}`}
                      value={form.plates[key][axis]}
                      min={HOME_PLATE_LIMITS[axis].min}
                      max={HOME_PLATE_LIMITS[axis].max}
                      onChange={(next) =>
                        movePlate(key, { ...form.plates[key], [axis]: next })
                      }
                    />
                  ))}
                  <div className={handles.homeEditorPlateTip}>
                    <span aria-hidden="true">Ponta</span>
                    <Segmented
                      label={`Ponta de ${name}`}
                      value={form.plates[key].tip ?? 'down'}
                      options={TIPS}
                      onChange={(tip) => setTip(key, tip)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={button}
            onClick={() => editor.setDialog('positions')}
          >
            Restaurar posições padrão
          </button>
        </section>
      </div>

      {confirming && (
        <ConfirmModal
          isOpen
          onClose={() => editor.setDialog(null)}
          onConfirm={confirming.action}
          title={confirming.title}
          message={confirming.message}
          confirmLabel={confirming.confirmLabel}
          variant={confirming.variant}
        />
      )}
    </div>
  );
};

export default HomeEditor;
