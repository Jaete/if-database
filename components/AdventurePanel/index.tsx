'use client';

import type { IAdventureView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isStalePending, isStalePendingLoot } from '@/lib/adventure';
import {
  XP_RETRYING_LABEL,
  XP_RETRY_LABEL,
  characterCount,
  payoutState,
  forumProfileUrl,
  formatAdventureDate,
  topicLabel,
  xpPlayerNotice,
} from '@/lib/adventureFormat';
import { useEmbedAutoHeight } from '@/hooks/useEmbedAutoHeight';
import { useAdventurePanel } from './useAdventurePanel';
import { CheckIcon, PlusIcon, RefreshIcon } from '../Icons';
import AdventureWatcherList from '../AdventureWatcherList';
import ParticipantList from './ParticipantList';
import ParticipantPicker from './ParticipantPicker';
import StateCard from './StateCard';
import AdventurePanelHandles from './handles';
import '@/styles/components/adventurePanel.scss';

interface IProps {
  topicId: number;
  forumOrigin?: string;
  /** First paint, read on the server. Flags arrive after the handshake. */
  initialAdventure: IAdventureView | null;
}

/** The [aventura] embed: who is in the adventure and, for the narrator, the editor. */
const AdventurePanel = ({ topicId, forumOrigin, initialAdventure }: IProps) => {
  const handles = useCssHandles(AdventurePanelHandles);
  const panel = useAdventurePanel({ topicId, forumOrigin, initialAdventure });
  const { adventure } = panel;
  useEmbedAutoHeight(forumOrigin);

  const btn = (...mods: string[]) =>
    [
      handles.adventureBtn,
      ...mods.map((m) => applyModifiers(handles.adventureBtn, m)),
    ].join(' ');

  const title = topicLabel(topicId, adventure?.topicTitle);

  // ── No adventure yet (or not known yet) ──
  if (!adventure) {
    if (panel.identityState === 'failed') {
      return (
        <section className={handles.adventurePanel} aria-label="Aventura">
          <StateCard
            title="Não foi possível identificar sua conta do fórum"
            text="O fórum não confirmou quem está lendo. Verifique se você está conectado e tente de novo."
          >
            <button
              type="button"
              className={btn('secondary')}
              onClick={panel.refresh}
            >
              Tentar de novo
            </button>
          </StateCard>
        </section>
      );
    }

    if (panel.phase === 'loading') {
      return (
        <section
          className={handles.adventurePanel}
          aria-busy="true"
          aria-label="Aventura"
        >
          <header className={handles.adventureHeader} aria-hidden="true">
            <div className={handles.adventureHeaderText}>
              <span
                className={`${handles.adventureSkeleton} ${handles.adventureSkeletonLine}`}
              />
              <span
                className={`${handles.adventureSkeleton} ${handles.adventureSkeletonLine}`}
              />
            </div>
          </header>
          <div className={handles.adventureBody}>
            <div className={handles.adventureParty} aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className={handles.adventureSkeletonCard}>
                  <span
                    className={`${handles.adventureSkeleton} ${handles.adventureSkeletonAvatar}`}
                  />
                  <span className={handles.adventureSkeletonLines}>
                    <span
                      className={`${handles.adventureSkeleton} ${handles.adventureSkeletonLine}`}
                    />
                    <span
                      className={`${handles.adventureSkeleton} ${applyModifiers(handles.adventureSkeletonLine, 'short')}`}
                    />
                  </span>
                </div>
              ))}
            </div>
            <p className={handles.adventureLive} role="status">
              <span className={handles.adventureSpinner} />
              Conferindo quem está lendo no fórum…
            </p>
          </div>
        </section>
      );
    }

    return (
      <section className={handles.adventurePanel} aria-label="Aventura">
        {panel.phase === 'error' ? (
          <StateCard
            title="Não foi possível carregar a aventura"
            text="Verifique a conexão e tente de novo."
          >
            <button
              type="button"
              className={btn('secondary')}
              onClick={() => void panel.reload()}
            >
              Tentar de novo
            </button>
          </StateCard>
        ) : panel.canCreate ? (
          <StateCard
            title={title}
            text="Este tópico ainda não é uma aventura. Quem iniciar fica como narrador, ligado à sua conta do fórum, e escolhe as fichas que participam."
            error={panel.startError}
            hint={
              panel.me && (
                <>
                  Você inicia como narrador: <b>{panel.me.username}</b>
                </>
              )
            }
          >
            <button
              type="button"
              className={btn('primary')}
              onClick={() => void panel.start()}
              disabled={panel.starting}
            >
              {panel.starting ? 'Iniciando…' : 'Iniciar aventura'}
            </button>
          </StateCard>
        ) : (
          <StateCard
            title="Aventura ainda não iniciada"
            text="O narrador ainda não reuniu o grupo. Quando começar, os personagens aparecem aqui."
          />
        )}
      </section>
    );
  }

  // ── The adventure ──
  const finished = adventure.status === 'finished';
  const editing = panel.editing && panel.canEdit && !finished;
  const count = adventure.participants.length;
  const profile = forumProfileUrl(forumOrigin, adventure.narrator.forumUserId);
  // XP, items and gil all count: a delivery is failed/pending while any part is.
  const failed = adventure.participants.filter(
    (p) => payoutState(p) === 'failed'
  );
  const pending = adventure.participants.filter(
    (p) => payoutState(p) === 'pending'
  );
  // The server resends failed ones and stale pending ones (not a run in flight).
  const stalePending = pending.filter(
    (p) => isStalePending(p) || isStalePendingLoot(p)
  );
  const retriable = failed.length + stalePending.length > 0;
  const showXpNotice = finished && failed.length + pending.length > 0;
  const since = stalePending
    .flatMap((p) => [p.xpPendingSince, p.lootPendingSince])
    .filter((s): s is string => !!s)
    .sort()[0];
  const date = formatAdventureDate(
    finished ? adventure.finishedAt : adventure.createdAt
  );

  return (
    <section className={handles.adventurePanel} aria-label="Aventura">
      <header className={handles.adventureHeader}>
        <div className={handles.adventureHeaderText}>
          <div className={handles.adventureTitleRow}>
            <span className={handles.adventureEyebrow}>Aventura</span>
            <h2 className={handles.adventureTitle} title={title}>
              {title}
            </h2>
            {finished && (
              <span className={handles.adventureSeal}>
                <CheckIcon />
                Finalizada
              </span>
            )}
            {editing && (
              <span className={handles.adventureChip}>Editando o grupo</span>
            )}
          </div>
          <p className={handles.adventureMeta}>
            Narrador{' '}
            {profile ? (
              <a
                className={handles.adventureLink}
                href={profile}
                target="_top"
                title={`Perfil de ${adventure.narrator.username} no fórum`}
              >
                {adventure.narrator.username}
              </a>
            ) : (
              <b>{adventure.narrator.username}</b>
            )}{' '}
            · {characterCount(count)}
            {adventure.watchers.length > 0 &&
              ` · ${adventure.watchers.length} sem ficha`}
            {date && ` · ${finished ? 'finalizada' : 'iniciada'} em ${date}`}
          </p>
        </div>
        {panel.canEdit && !finished && (
          <div className={handles.adventureActions}>
            {editing ? (
              <button
                type="button"
                className={btn('primary', 'sm')}
                title="As alterações do grupo já ficam salvas a cada passo"
                onClick={panel.stopEditing}
              >
                Salvar e voltar
              </button>
            ) : (
              <button
                type="button"
                className={btn('secondary', 'sm')}
                onClick={panel.startEditing}
              >
                Editar grupo
              </button>
            )}
          </div>
        )}
      </header>

      {editing ? (
        <ParticipantPicker
          participants={adventure.participants}
          candidates={panel.candidates}
          candidatesState={panel.candidatesState}
          query={panel.query}
          pendingId={panel.pendingId}
          rowErrors={panel.rowErrors}
          notice={panel.notice}
          bulkPending={panel.bulkPending}
          bulkNotice={panel.bulkNotice}
          confirmId={panel.confirmId}
          removingId={panel.removingId}
          removeError={panel.removeError}
          onQuery={panel.setQuery}
          onAdd={(c) => void panel.add(c)}
          onAddMany={(list) => void panel.addMany(list)}
          onAskRemove={panel.askRemove}
          onCancelRemove={panel.cancelRemove}
          onRemove={(id) => void panel.remove(id)}
          onReloadCandidates={() => void panel.loadCandidates()}
          held={panel.held}
          topicId={topicId}
          forumOrigin={forumOrigin}
          onDeleteEntry={panel.removeEntry}
          onDismissHeld={panel.dismissHeld}
          watchers={adventure.watchers}
          onSearchPlayers={panel.searchPlayers}
          onAddWatchers={panel.addWatchers}
          onRemoveWatcher={panel.removeWatcher}
        />
      ) : (
        <div className={handles.adventureBody}>
          {count === 0 ? (
            <StateCard
              inline
              title="Nenhum personagem no grupo"
              text={
                panel.canEdit && !finished
                  ? 'Escolha as fichas que participam desta aventura.'
                  : 'O narrador ainda não escolheu as fichas que participam.'
              }
            >
              {panel.canEdit && !finished && (
                <button
                  type="button"
                  className={btn('primary')}
                  onClick={panel.startEditing}
                >
                  <PlusIcon />
                  Adicionar personagens
                </button>
              )}
            </StateCard>
          ) : (
            <ParticipantList
              participants={adventure.participants}
              finished={finished}
              ledger={adventure.ledger}
              onOpenSheet={panel.openSheet}
            />
          )}
          <AdventureWatcherList watchers={adventure.watchers} />
          {showXpNotice && (
            <div
              className={`${handles.adventureXpNotice}${
                failed.length > 0
                  ? ` ${applyModifiers(handles.adventureXpNotice, 'error')}`
                  : ''
              }`}
              role="status"
            >
              <p className={handles.adventureXpNoticeText}>
                {panel.canEdit ? (
                  <>
                    <b>
                      {failed.length > 0
                        ? 'Entrega não concluída (XP, itens ou gil)'
                        : 'Entrega a caminho (XP, itens ou gil)'}
                      {failed.length === 0 && since
                        ? ` desde ${formatAdventureDate(since).slice(0, 5)}`
                        : ''}
                      .
                    </b>{' '}
                    {retriable
                      ? 'O reenvio vale para o grupo todo e só entrega o que falta; quem já recebeu não recebe de novo.'
                      : 'A entrega está em andamento. Aguarde alguns minutos.'}
                  </>
                ) : failed.length > 0 ? (
                  xpPlayerNotice('failed')
                ) : stalePending.length > 0 ? (
                  xpPlayerNotice('pending', since)
                ) : (
                  'Entrega a caminho'
                )}
              </p>
              {panel.canEdit && retriable && (
                <button
                  type="button"
                  className={btn('secondary', 'sm')}
                  disabled={panel.retrying}
                  aria-busy={panel.retrying}
                  onClick={() => void panel.retryXp()}
                >
                  <RefreshIcon />
                  {panel.retrying ? XP_RETRYING_LABEL : XP_RETRY_LABEL}
                </button>
              )}
              {panel.retryError && (
                <p className={handles.adventureXpNoticeError} role="alert">
                  {panel.retryError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default AdventurePanel;
