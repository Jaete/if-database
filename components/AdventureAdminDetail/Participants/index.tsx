'use client';

import { useEffect, useRef, useState } from 'react';
import {
  formatAdventureDate,
  formatAdventureDateTime,
  type IAdventureAdminParticipant,
  type IAdventureAdminView,
} from '@/lib/adventureAdminClient';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isStalePending, isStalePendingLoot } from '@/lib/adventure';
import {
  XP_RETRY_LABEL,
  XP_RETRYING_LABEL,
  lootAmountLabel,
  lootStateLabel,
  xpStateLabel,
} from '@/lib/adventureFormat';
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  ExternalLinkIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
} from '../../Icons';
import type { ILedgerEntryView } from '@/services/adventure.service';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';
import AdventureWatcherList from '../../AdventureWatcherList';
import AdventureWatcherSearch from '../../AdventureWatcherSearch';
import AdventureHeldEntries from '../../AdventureHeldEntries';
import AdventurePortrait from '../../AdventurePortrait';
import AdventureAdminHandles from '../../AdventureAdmin/handles';
import AdventureAdminDetailHandles from '../handles';
import ParticipantsHandles from './handles';

interface IProps {
  view: IAdventureAdminView;
  canWrite: boolean;
  busy: string | null;
  pickerOpen: boolean;
  removing: string | null;
  /** Removal refused: the open entries that hold this character. */
  held: { playerId: string; entries: ILedgerEntryView[] } | null;
  onDismissHeld: () => void;
  onOpenPicker: () => void;
  onAskRemove: (playerId: string | null) => void;
  onRemove: (playerId: string, name: string) => void;
  onRetryXp: () => void;
  onSearchPlayers: (
    query: string,
    signal: AbortSignal
  ) => Promise<IPlayerSearchResult[]>;
  onAddWatchers: (forumUserIds: number[]) => Promise<string | null>;
  onRemoveWatcher: (forumUserId: number) => Promise<string | null>;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');

const nameOf = (p: IAdventureAdminParticipant) =>
  p.sheet?.name || 'Ficha removida';

/** The group of the adventure: editable while active, read-only with XP once finished. */
const Participants = ({
  view,
  canWrite,
  busy,
  pickerOpen,
  removing,
  held,
  onDismissHeld,
  onOpenPicker,
  onAskRemove,
  onRemove,
  onRetryXp,
  onSearchPlayers,
  onAddWatchers,
  onRemoveWatcher,
}: IProps) => {
  const handles = useCssHandles(ParticipantsHandles);
  const page = useCssHandles(AdventureAdminDetailHandles);
  const shared = useCssHandles(AdventureAdminHandles);
  const finished = view.status === 'finished';
  const sectionRef = useRef<HTMLElement>(null);
  const askedRef = useRef<string | null>(null);

  // The confirmation panel takes the row's button with it; when it closes, the
  // keyboard user lands back on the "Remover" button they came from.
  useEffect(() => {
    const asked = askedRef.current;
    askedRef.current = removing;
    if (removing !== null || asked === null) return;
    sectionRef.current
      ?.querySelector<HTMLElement>(`[data-remove-for="${asked}"]`)
      ?.focus();
  }, [removing]);

  const [addingPlayer, setAddingPlayer] = useState(false);
  const retrying = busy === 'retry';
  const total = view.participants.reduce(
    (sum, p) => sum + (p.xpStatus === 'granted' ? (p.xpAwarded ?? 0) : 0),
    0
  );

  // The server resends the whole group: failed ones and stale pending ones.
  const retriable = view.participants.some(
    (p) =>
      p.xpStatus === 'failed' ||
      p.lootStatus === 'failed' ||
      isStalePending(p) ||
      isStalePendingLoot(p)
  );
  const small = `${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`;

  const retryButton = (name: string) => (
    <button
      type="button"
      className={small}
      disabled={!canWrite || busy !== null}
      aria-label={`${XP_RETRY_LABEL} (inclui ${name})`}
      title="Reenvia XP, itens e gil de todos os que falharam ou ficaram a caminho"
      onClick={onRetryXp}
    >
      <RefreshIcon />
      {retrying ? XP_RETRYING_LABEL : 'Reenviar'}
    </button>
  );

  const xp = (p: IAdventureAdminParticipant, name: string) => {
    if (p.xpStatus === 'granted') {
      return (
        <div className={handles.detailGroupXp}>
          <b className={handles.detailGroupXpValue}>
            {p.xpAwarded ? `+${fmt(p.xpAwarded)}` : '0'} XP
          </b>
          <span
            className={`${handles.detailGroupXpState} ${applyModifiers(handles.detailGroupXpState, 'ok')}`}
          >
            <CheckIcon />
            {xpStateLabel('granted')}
          </span>
        </div>
      );
    }
    if (p.xpStatus === 'pending') {
      return (
        <div className={handles.detailGroupXp}>
          <b className={handles.detailGroupXpValue}>
            +{fmt(p.xpAwarded ?? 0)} XP
          </b>
          <span className={handles.detailGroupXpState}>
            <ClockIcon />
            {xpStateLabel('pending')}
            {p.xpPendingSince
              ? ` desde ${formatAdventureDateTime(p.xpPendingSince)}`
              : ''}
          </span>
          {isStalePending(p) && retryButton(name)}
        </div>
      );
    }
    if (p.xpStatus === 'failed') {
      return (
        <div className={handles.detailGroupXp}>
          <b
            className={`${handles.detailGroupXpValue} ${applyModifiers(handles.detailGroupXpValue, 'muted')}`}
          >
            +{fmt(p.xpAwarded ?? 0)} XP
          </b>
          <span
            className={`${handles.detailGroupXpState} ${applyModifiers(handles.detailGroupXpState, 'error')}`}
          >
            <AlertIcon />
            {xpStateLabel('failed')}
          </span>
          {p.xpError && (
            <span className={handles.detailGroupXpError}>{p.xpError}</span>
          )}
          {retryButton(name)}
        </div>
      );
    }
    return (
      <div className={handles.detailGroupXp}>
        <b
          className={`${handles.detailGroupXpValue} ${applyModifiers(handles.detailGroupXpValue, 'muted')}`}
        >
          sem XP
        </b>
      </div>
    );
  };

  // Items and gil of the finish (the retry button above covers them too).
  const loot = (p: IAdventureAdminParticipant, name: string) => {
    if (!p.lootStatus) return null;
    const amount = lootAmountLabel(p) || 'itens e gil';
    const state = p.lootStatus;
    return (
      <div className={handles.detailGroupXp}>
        <b
          className={`${handles.detailGroupXpValue}${
            state === 'failed'
              ? ` ${applyModifiers(handles.detailGroupXpValue, 'muted')}`
              : ''
          }`}
        >
          {amount}
        </b>
        <span
          className={`${handles.detailGroupXpState}${
            state === 'granted'
              ? ` ${applyModifiers(handles.detailGroupXpState, 'ok')}`
              : state === 'failed'
                ? ` ${applyModifiers(handles.detailGroupXpState, 'error')}`
                : ''
          }`}
        >
          {state === 'granted' ? (
            <CheckIcon />
          ) : state === 'failed' ? (
            <AlertIcon />
          ) : (
            <ClockIcon />
          )}
          {lootStateLabel(state)}
        </span>
        {state === 'failed' && p.lootError && (
          <span className={handles.detailGroupXpError}>{p.lootError}</span>
        )}
        {(state === 'failed' || isStalePendingLoot(p)) && retryButton(name)}
      </div>
    );
  };

  return (
    <section
      ref={sectionRef}
      className={`${page.adventureDetailPanel} ${page.adventureDetailPanelOrnament}`}
      aria-labelledby="adventure-detail-group"
    >
      <h2
        id="adventure-detail-group"
        className={page.adventureDetailPanelTitle}
      >
        {finished ? 'Grupo e XP' : 'Grupo'}
        <em className={page.adventureDetailCount}>
          {view.participants.length}
        </em>
        <span className={page.adventureDetailSpacer} />
        {finished && retriable && (
          <button
            type="button"
            className={small}
            disabled={!canWrite || busy !== null}
            aria-busy={retrying}
            onClick={onRetryXp}
          >
            <RefreshIcon />
            {retrying ? XP_RETRYING_LABEL : XP_RETRY_LABEL}
          </button>
        )}
        {!finished && !pickerOpen && (
          <button
            type="button"
            className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'secondary')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`}
            disabled={!canWrite}
            onClick={onOpenPicker}
          >
            <PlusIcon />
            Adicionar fichas
          </button>
        )}
        {!finished && (
          <button
            type="button"
            className={small}
            disabled={!canWrite}
            aria-expanded={addingPlayer}
            onClick={() => setAddingPlayer((open) => !open)}
          >
            {addingPlayer ? <CloseIcon /> : <PlusIcon />}
            {addingPlayer ? 'Fechar busca' : 'Adicionar jogador'}
          </button>
        )}
      </h2>

      {!finished && canWrite && addingPlayer && (
        <AdventureWatcherSearch
          onSearch={onSearchPlayers}
          onAdd={onAddWatchers}
          addedIds={view.watchers.map((w) => w.forumUserId)}
          disabled={busy !== null}
        />
      )}

      {view.participants.length === 0 && (
        <p className={page.adventureDetailEmpty}>
          Ninguém no grupo ainda.
          {!finished && canWrite && ' Use “Adicionar fichas”.'}
        </p>
      )}

      {view.participants.map((p) => {
        const name = nameOf(p);
        const adder = p.addedBy.username ?? `#${p.addedBy.forumUserId}`;
        if (removing === p.playerId) {
          return (
            <div key={p.playerId} className={handles.detailGroupRow}>
              <div className={handles.detailGroupConfirm} role="group">
                <p>
                  Remover <b>{name}</b> do grupo? A ficha fica livre para outra
                  aventura.
                </p>
                <button
                  type="button"
                  className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'ghost')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`}
                  disabled={busy !== null}
                  onClick={() => onAskRemove(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className={`${shared.adventureAdminBtn} ${applyModifiers(shared.adventureAdminBtn, 'danger')} ${applyModifiers(shared.adventureAdminBtn, 'small')}`}
                  disabled={busy !== null}
                  aria-busy={busy === 'remove:' + p.playerId}
                  onClick={() => onRemove(p.playerId, name)}
                >
                  {busy === 'remove:' + p.playerId ? 'Removendo…' : 'Remover'}
                </button>
              </div>
            </div>
          );
        }
        if (held && held.playerId === p.playerId && held.entries.length > 0) {
          return (
            <div key={p.playerId} className={handles.detailGroupRow}>
              <AdventureHeldEntries
                name={name}
                playerId={p.playerId}
                entries={held.entries}
                topicId={view.forumTopicId}
                canEdit={false}
                onKeep={onDismissHeld}
              />
            </div>
          );
        }
        return (
          <div key={p.playerId} className={handles.detailGroupRow}>
            <AdventurePortrait name={name} image={p.sheet?.image} size="md" />
            <div className={handles.detailGroupInfo}>
              <span className={handles.detailGroupName}>{name}</span>
              {p.sheet && (
                <span className={handles.detailGroupSub}>
                  {p.sheet.class ? `${p.sheet.class} · ` : ''}Nv {p.sheet.level}
                  {p.sheet.ownerUsername && (
                    <>
                      {' '}
                      · jogador <b>{p.sheet.ownerUsername}</b>
                    </>
                  )}
                </span>
              )}
              {p.sheetState !== 'ok' && (
                <span className={handles.detailGroupSheetFlag}>
                  <AlertIcon />
                  {p.sheetState === 'missing'
                    ? 'A ficha foi apagada'
                    : 'Ficha sem aprovação'}
                </span>
              )}
              <span className={handles.detailGroupMeta}>
                entrou em {formatAdventureDate(p.addedAt)} por {adder}
              </span>
            </div>
            <div className={handles.detailGroupSide}>
              {finished ? (
                <>
                  {xp(p, name)}
                  {loot(p, name)}
                </>
              ) : (
                <button
                  type="button"
                  className={handles.detailGroupRemove}
                  data-remove-for={p.playerId}
                  disabled={!canWrite || busy !== null}
                  aria-label={`Remover ${name} do grupo`}
                  title="Remover do grupo"
                  onClick={() => onAskRemove(p.playerId)}
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          </div>
        );
      })}

      <AdventureWatcherList
        watchers={view.watchers}
        onRemove={finished || !canWrite ? undefined : onRemoveWatcher}
        disabled={busy !== null}
      />

      {!finished && (
        <div className={handles.detailGroupFinish}>
          <p className={handles.detailGroupFinishText}>
            Para finalizar e dar XP: abra o tópico no fórum e use o quadro do{' '}
            [aventura].
          </p>
          <a
            className={small}
            href={view.topicUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLinkIcon />
            Abrir o tópico
          </a>
        </div>
      )}

      {finished && (
        <>
          <div className={handles.detailGroupTotal}>
            <span>{xpStateLabel('granted')} ao grupo</span>
            <b>{fmt(total)} XP</b>
          </div>
          <p className={handles.detailGroupLock}>
            <LockIcon />
            Aventura finalizada: o grupo não muda. Reabra para alterar o grupo.
          </p>
        </>
      )}
    </section>
  );
};

export default Participants;
