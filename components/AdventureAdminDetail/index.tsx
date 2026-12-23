'use client';

import Link from 'next/link';
import type {
  IAdventureAdminView,
  INarratorOption,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import {
  useAdventureAdminDetail,
  type AdventureDetailAccess,
} from './useAdventureAdminDetail';
import { ArrowLeftIcon, LockIcon, AlertIcon, FlagIcon } from '../Icons';
import InlineNotice from '../InlineNotice';
import PageState from '../PageState';
import AdventureAdminHandles from '../AdventureAdmin/handles';
import ActivityLog from './ActivityLog';
import CandidatePicker from './CandidatePicker';
import DangerZone from './DangerZone';
import DataForm from './DataForm';
import DeleteModal from './DeleteModal';
import DetailHeader from './DetailHeader';
import DetailSkeleton from './DetailSkeleton';
import Participants from './Participants';
import ReopenModal from './ReopenModal';
import AdventureAdminDetailHandles from './handles';
import '@/styles/components/adventureAdminDetail.scss';
import '@/styles/components/adventureAdmin.scss';

interface IProps {
  topicId: number;
  /** Rendered by the server; null when not allowed there or it failed. */
  initialView: IAdventureAdminView | null;
  narrators: INarratorOption[] | null;
  access: AdventureDetailAccess;
  /** Admin linked to the forum: the only one who may change adventures. */
  canWrite: boolean;
  /** Arrived from the create modal (`?criada=1`). */
  justCreated: boolean;
}

const AdventureAdminDetail = ({
  topicId,
  initialView,
  narrators,
  access,
  canWrite,
  justCreated,
}: IProps) => {
  const handles = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const detail = useAdventureAdminDetail({
    topicId,
    initialView,
    narrators,
    access,
    canWrite,
    justCreated,
  });
  const { phase, view, group, form } = detail;

  const backLink = (
    <Link
      href="/aventuras"
      className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'ghost')} ${applyModifiers(shared.adventureAdminBtn, 'small')} ${handles.adventureDetailBack}`}
    >
      <ArrowLeftIcon />
      Aventuras
    </Link>
  );

  if (phase === 'denied') {
    return (
      <div className={handles.adventureDetail}>
        <PageState
          icon={<LockIcon />}
          title="Esta página é da administração"
          text="Narradores cuidam das próprias aventuras no tópico do fórum, pelo quadro do [aventura]."
        >
          <Link
            href="/"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
          >
            Voltar ao início
          </Link>
        </PageState>
      </div>
    );
  }

  if (phase === 'notfound') {
    return (
      <div className={handles.adventureDetail}>
        <PageState
          icon={<FlagIcon />}
          title="Aventura não encontrada"
          text={`Não existe aventura para o tópico #${topicId}. Ela pode ter sido excluída.`}
        >
          <Link
            href="/aventuras"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
          >
            Ver todas as aventuras
          </Link>
        </PageState>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className={handles.adventureDetail}>
        {backLink}
        <PageState
          icon={<AlertIcon />}
          tone="error"
          title="Não foi possível carregar a aventura"
          text="O servidor não respondeu. Nada foi alterado; confira a conexão e tente de novo."
        >
          <button
            type="button"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')}`}
            onClick={detail.retryLoad}
          >
            Tentar de novo
          </button>
        </PageState>
      </div>
    );
  }

  if (!view) return <DetailSkeleton />;

  const busy = detail.busy !== null;
  return (
    <div className={handles.adventureDetail}>
      {backLink}
      <DetailHeader view={view} />

      {detail.notice && (
        <div className={handles.adventureDetailNotice}>
          <InlineNotice
            tone={detail.notice.tone}
            onDismiss={detail.dismissNotice}
          >
            {detail.notice.text}
          </InlineNotice>
        </div>
      )}

      <div className={handles.adventureDetailGrid}>
        <div className={handles.adventureDetailColumn}>
          <Participants
            view={view}
            canWrite={detail.canWrite}
            busy={detail.busy}
            pickerOpen={group.pickerOpen}
            removing={group.removing}
            held={group.held}
            onDismissHeld={group.dismissHeld}
            onOpenPicker={group.openPicker}
            onAskRemove={group.askRemove}
            onRemove={group.remove}
            onRetryXp={group.retryXp}
            onSearchPlayers={group.searchPlayers}
            onAddWatchers={group.addWatchers}
            onRemoveWatcher={group.removeWatcher}
          />
          {view.status === 'active' && group.pickerOpen && detail.canWrite && (
            <CandidatePicker
              view={view}
              version={group.candidatesVersion}
              busy={detail.busy}
              onAddMany={group.addMany}
              onClose={group.closePicker}
            />
          )}
        </div>
        <div className={handles.adventureDetailColumn}>
          <DataForm
            view={view}
            narrators={detail.narrators}
            title={form.title}
            narrator={form.narrator}
            dirty={form.dirty}
            error={form.error}
            canWrite={detail.canWrite}
            saving={detail.busy === 'save'}
            locked={busy}
            onTitle={form.setTitle}
            onNarrator={form.setNarrator}
            onDiscard={form.discard}
            onSave={() => void form.save()}
          />
          <ActivityLog view={view} />
          <DangerZone
            view={view}
            canWrite={detail.canWrite}
            busy={busy}
            busyKey={detail.busy}
            onReopen={detail.openReopen}
            onRetryXp={group.retryXp}
            onDelete={detail.openDelete}
          />
        </div>
      </div>

      {detail.modal === 'reopen' && (
        <ReopenModal
          view={view}
          busy={detail.busy === 'reopen'}
          busyKey={detail.busy}
          onClose={detail.closeModal}
          onConfirm={() => void detail.reopen()}
          onRetryXp={group.retryXp}
        />
      )}
      {detail.modal === 'delete' && (
        <DeleteModal
          view={view}
          busy={detail.busy === 'delete'}
          error={detail.deleteError}
          onClose={detail.closeModal}
          onConfirm={(typed) => void detail.confirmDelete(typed)}
        />
      )}
    </div>
  );
};

export default AdventureAdminDetail;
