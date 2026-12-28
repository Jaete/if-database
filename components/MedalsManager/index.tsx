'use client';

import Link from 'next/link';
import type { IMedalView } from '@/lib/medal';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useMedalsManager } from './useMedalsManager';
import ConfirmModal from '../ConfirmModal';
import PageState from '../PageState';
import { ArrowLeftIcon, LockIcon, PlusIcon, UploadIcon } from '../Icons';
import MedalForm from './MedalForm';
import MedalHolders from './MedalHolders';
import MedalImport from './MedalImport';
import MedalList from './MedalList';
import MedalsManagerHandles from './handles';
import '@/styles/components/medalsManager.scss';

interface IProps {
  /** Empty for whoever may not manage medals. */
  initialMedals: IMedalView[];
  access: 'ok' | 'anonymous' | 'denied';
}

const deleteMessage = (holders: number) =>
  `${
    holders === 0
      ? 'Ninguém recebeu esta medalha.'
      : holders === 1
        ? '1 conta perde esta medalha e ela some do perfil.'
        : `${holders} contas perdem esta medalha e ela some dos perfis.`
  } Não dá para desfazer.`;

/** The medal CMS: list, form, holders and import. */
const MedalsManager = ({ initialMedals, access }: IProps) => {
  const handles = useCssHandles(MedalsManagerHandles);
  const cms = useMedalsManager(initialMedals);
  const { view, current, medals } = cms;
  const button = (variant: 'primary' | 'secondary') =>
    `${handles.medalsButton} ${applyModifiers(handles.medalsButton, variant)}`;

  if (access !== 'ok') {
    return (
      <div className={handles.medals}>
        <PageState
          icon={<LockIcon />}
          title={
            access === 'anonymous'
              ? 'Entre para cuidar das medalhas'
              : 'Você não tem acesso a esta página'
          }
          text="As medalhas são dos narradores e admins."
        >
          <Link href="/" className={button('secondary')}>
            <ArrowLeftIcon />
            Voltar ao início
          </Link>
        </PageState>
      </div>
    );
  }

  const actions = (
    <div className={handles.medalsHeadActions}>
      <button
        type="button"
        className={button('secondary')}
        onClick={cms.openImport}
      >
        <UploadIcon />
        Importar
      </button>
      <button
        type="button"
        className={button('primary')}
        onClick={() => cms.open(null)}
      >
        <PlusIcon />
        Nova medalha
      </button>
    </div>
  );

  const title =
    view.name === 'list'
      ? 'Medalhas'
      : view.name === 'import'
        ? 'Importar medalhas'
        : (current?.title ?? 'Nova medalha');

  return (
    <div className={handles.medals}>
      <header className={handles.medalsHead}>
        <div className={handles.medalsHeadText}>
          {view.name !== 'list' && (
            <button
              type="button"
              className={handles.medalsBack}
              onClick={cms.back}
            >
              <ArrowLeftIcon />
              Medalhas
            </button>
          )}
          <h1 className={handles.medalsTitle}>{title}</h1>
          {view.name === 'list' && (
            <p className={handles.medalsLead}>
              As medalhas aparecem no perfil de quem as recebeu, em cada
              mensagem do fórum.
            </p>
          )}
        </div>
        {view.name === 'list' && medals.length > 0 && actions}
        {view.name === 'edit' && current && (
          <div
            className={handles.medalsTabs}
            role="group"
            aria-label="Parte da medalha"
          >
            {(['medal', 'holders'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={handles.medalsTab}
                aria-pressed={view.tab === tab}
                onClick={() => cms.showTab(tab)}
              >
                {tab === 'medal' ? 'Medalha' : `Quem tem (${current.holders})`}
              </button>
            ))}
          </div>
        )}
      </header>

      <p className={handles.medalsSaved} role="status">
        {cms.notice}
      </p>
      {cms.failure && (
        <p className={handles.medalsFailure} role="alert">
          {cms.failure}
        </p>
      )}

      {view.name === 'list' &&
        (medals.length ? (
          <MedalList
            medals={medals}
            query={cms.query}
            onQuery={cms.setQuery}
            onOpen={(id) => cms.open(id)}
            onHolders={(id) => cms.open(id, 'holders')}
          />
        ) : (
          <PageState
            icon={<PlusIcon />}
            title="Nenhuma medalha ainda"
            text="Crie a primeira com um ícone, um título e uma descrição."
          >
            {actions}
          </PageState>
        ))}

      {view.name === 'import' && (
        <MedalImport
          medals={medals}
          onImported={cms.setMedals}
          onDone={cms.back}
        />
      )}

      {view.name === 'edit' && view.tab === 'medal' && (
        <MedalForm
          draft={cms.draft}
          errors={cms.errors}
          others={medals.filter((m) => m.id !== view.id).slice(0, 2)}
          isNew={!current}
          busy={cms.busy}
          onChange={cms.change}
          onSubmit={() => void cms.save()}
          onCancel={cms.back}
          onDelete={() => cms.setDeleting(true)}
        />
      )}

      {view.name === 'edit' && view.tab === 'holders' && current && (
        <MedalHolders
          key={current.id}
          medalId={current.id}
          onCount={cms.setHolders}
          onNotice={cms.setNotice}
        />
      )}

      <ConfirmModal
        isOpen={cms.deleting && !!current}
        onClose={() => cms.setDeleting(false)}
        onConfirm={() => void cms.remove()}
        title={`Excluir “${current?.title ?? ''}”?`}
        message={deleteMessage(current?.holders ?? 0)}
        confirmLabel="Excluir medalha"
      />
      <ConfirmModal
        isOpen={!!cms.leaving}
        onClose={cms.keepEditing}
        onConfirm={cms.discard}
        title="Descartar alterações?"
        message="O que você mudou nesta medalha ainda não foi salvo."
        confirmLabel="Descartar"
        cancelLabel="Continuar editando"
      />
    </div>
  );
};

export default MedalsManager;
