'use client';

import { useMemo, useState } from 'react';
import type {
  IAdventureParticipantView,
  IAdventureWatcherView,
  ICandidate,
  ILedgerEntryView,
} from '@/services/adventure.service';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { MAX_BULK_ADD, topicLabel } from '@/lib/adventureFormat';
import AdventurePortrait from '../../AdventurePortrait';
import AdventureHeldEntries from '../../AdventureHeldEntries';
import AdventureWatcherList from '../../AdventureWatcherList';
import AdventureWatcherSearch from '../../AdventureWatcherSearch';
import ItemSearch from '../../ItemSearch';
import { AlertIcon, CheckIcon, CloseIcon, PlusIcon } from '../../Icons';
import ParticipantPickerHandles from './handles';

interface IProps {
  participants: IAdventureParticipantView[];
  candidates: ICandidate[];
  candidatesState: 'idle' | 'loading' | 'ready' | 'error';
  query: string;
  pendingId: string | null;
  rowErrors: Record<string, string>;
  notice: { name: string; message: string } | null;
  bulkPending: boolean;
  bulkNotice: { tone: 'success' | 'error'; text: string } | null;
  confirmId: string | null;
  removingId: string | null;
  removeError: string;
  onQuery: (value: string) => void;
  onAdd: (candidate: ICandidate) => void;
  onAddMany: (candidates: ICandidate[]) => void;
  onAskRemove: (playerId: string) => void;
  onCancelRemove: () => void;
  onRemove: (playerId: string) => void;
  onReloadCandidates: () => void;
  /** Removal refused: the open entries that hold this character. */
  held: { playerId: string; entries: ILedgerEntryView[] } | null;
  topicId: number;
  forumOrigin?: string;
  onDeleteEntry: (entry: ILedgerEntryView) => Promise<string | null>;
  onDismissHeld: () => void;
  watchers: IAdventureWatcherView[];
  onSearchPlayers: (
    query: string,
    signal: AbortSignal
  ) => Promise<IPlayerSearchResult[]>;
  onAddWatchers: (forumUserIds: number[]) => Promise<string | null>;
  onRemoveWatcher: (forumUserId: number) => Promise<string | null>;
}

const matches = (c: ICandidate, q: string) =>
  !q ||
  `${c.player.name} ${c.player.class} ${c.player.ownerUsername ?? ''}`
    .toLowerCase()
    .includes(q.trim().toLowerCase());

/** Edit mode: the group on one side, every approved sheet on the other. */
const ParticipantPicker = ({
  participants,
  candidates,
  candidatesState,
  query,
  pendingId,
  rowErrors,
  notice,
  bulkPending,
  bulkNotice,
  confirmId,
  removingId,
  removeError,
  onQuery,
  onAdd,
  onAddMany,
  onAskRemove,
  onCancelRemove,
  onRemove,
  onReloadCandidates,
  held,
  topicId,
  forumOrigin,
  onDeleteEntry,
  onDismissHeld,
  watchers,
  onSearchPlayers,
  onAddWatchers,
  onRemoveWatcher,
}: IProps) => {
  const handles = useCssHandles(ParticipantPickerHandles);
  const btn = (...mods: string[]) =>
    [
      handles.adventureBtn,
      ...mods.map((m) => applyModifiers(handles.adventureBtn, m)),
    ].join(' ');

  const { usable, blocked, free } = useMemo(() => {
    const shown = candidates.filter((c) => matches(c, query));
    const rank = (c: ICandidate) => (c.state === 'available' ? 0 : 1);
    return {
      usable: shown
        .filter((c) => c.state === 'available' || c.state === 'inThis')
        .sort((a, b) => rank(a) - rank(b)),
      blocked: shown.filter(
        (c) => c.state === 'inOtherAdventure' || c.state === 'own'
      ),
      free: candidates.filter((c) => c.state === 'available').length,
    };
  }, [candidates, query]);

  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<'sheet' | 'player'>('sheet');
  // Only sheets still available count: the ones that just went in drop out.
  const chosen = usable.filter(
    (c) => c.state === 'available' && selected.includes(c.player._id)
  );
  const full = chosen.length >= MAX_BULK_ADD;
  const toggle = (id: string) =>
    setSelected((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );

  const confirming = participants.find((p) => p.player._id === confirmId);

  const heldBox = (p: IAdventureParticipantView) =>
    held && (
      <AdventureHeldEntries
        name={p.player.name}
        playerId={p.player._id}
        entries={held.entries}
        topicId={topicId}
        forumOrigin={forumOrigin}
        canEdit
        onDelete={onDeleteEntry}
        onKeep={onDismissHeld}
      />
    );
  const heldPerson = held
    ? participants.find((p) => p.player._id === held.playerId)
    : undefined;

  const confirmBox = (p: IAdventureParticipantView, asRow: boolean) => {
    const busy = removingId === p.player._id;
    const box = (
      <>
        <p className={handles.adventureConfirmText}>
          Remover <b>{p.player.name}</b> do grupo?
        </p>
        {removeError && (
          <p className={handles.adventureConfirmError} role="alert">
            {removeError}
          </p>
        )}
        <div className={handles.adventureConfirmActions}>
          <button
            type="button"
            className={btn('ghost', 'sm')}
            onClick={onCancelRemove}
            disabled={busy}
            autoFocus={asRow}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={btn('danger', 'sm')}
            onClick={() => onRemove(p.player._id)}
            disabled={busy}
          >
            {removeError ? 'Tentar de novo' : 'Remover'}
          </button>
        </div>
      </>
    );
    return box;
  };

  const status = (c: ICandidate) => {
    const id = c.player._id;
    if (rowErrors[id]) {
      return (
        <>
          <span
            className={`${handles.adventureTag} ${applyModifiers(handles.adventureTag, 'error')}`}
          >
            <AlertIcon /> Não salvou
          </span>
          <small title={rowErrors[id]}>{rowErrors[id]}</small>
          <button
            type="button"
            className={handles.adventureLinkButton}
            onClick={() => onAdd(c)}
          >
            Tentar de novo
          </button>
        </>
      );
    }
    if (pendingId === id) {
      return (
        <span className={handles.adventureTag} role="status">
          <span className={handles.adventureSpinner} /> Adicionando…
        </span>
      );
    }
    switch (c.state) {
      case 'available':
        return null;
      case 'inThis':
        return (
          <span
            className={`${handles.adventureTag} ${applyModifiers(handles.adventureTag, 'in')}`}
          >
            <CheckIcon /> Já participa
          </span>
        );
      case 'inOtherAdventure': {
        const other = c.otherAdventure;
        const label = other ? topicLabel(other.forumTopicId, other.title) : '';
        return (
          <>
            <span className={handles.adventureTag}>Em outra aventura</span>
            {label && <small title={label}>{label}</small>}
          </>
        );
      }
      default:
        return (
          <>
            <span className={handles.adventureTag}>Sua ficha</span>
            <small>narrador não joga</small>
          </>
        );
    }
  };

  const row = (c: ICandidate) => {
    const off = c.state === 'inOtherAdventure' || c.state === 'own';
    return (
      <li
        key={c.player._id}
        className={`${handles.adventureCandidate}${
          off ? ` ${applyModifiers(handles.adventureCandidate, 'off')}` : ''
        }`}
      >
        {c.state === 'available' ? (
          <label className={handles.adventureCheck}>
            <input
              type="checkbox"
              checked={selected.includes(c.player._id)}
              disabled={
                bulkPending ||
                pendingId !== null ||
                (full && !selected.includes(c.player._id))
              }
              aria-label={`Selecionar ${c.player.name}`}
              onChange={() => toggle(c.player._id)}
            />
          </label>
        ) : (
          <span className={handles.adventureCheck} />
        )}
        <AdventurePortrait name={c.player.name} image={c.player.image} />
        <span className={handles.adventureRowText}>
          <span className={handles.adventureRowName}>{c.player.name}</span>
          <span className={handles.adventureRowMeta}>
            {c.player.class} · Nv {c.player.level}
            {c.player.ownerUsername && (
              <>
                {' · jogador '}
                <b>{c.player.ownerUsername}</b>
              </>
            )}
          </span>
        </span>
        <span className={handles.adventureCandidateStatus}>{status(c)}</span>
      </li>
    );
  };

  return (
    <div className={handles.adventureEditor}>
      <section className={handles.adventureRoster} aria-label="Grupo">
        <p className={handles.adventureSectionLabel}>
          No grupo
          <em className={handles.adventureSectionCount}>
            {participants.length}
          </em>
        </p>
        {participants.length === 0 ? (
          <p className={handles.adventureEmptyList}>
            Ninguém ainda. Adicione fichas na lista.
          </p>
        ) : (
          <>
            <ul className={handles.adventureRosterList} role="list">
              {participants.map((p) =>
                p.player._id === confirmId ? (
                  <li
                    key={p.player._id}
                    className={`${handles.adventureRosterRow} ${applyModifiers(handles.adventureRosterRow, 'confirm')}`}
                  >
                    {confirmBox(p, true)}
                  </li>
                ) : heldPerson && p.player._id === heldPerson.player._id ? (
                  <li key={p.player._id} className={handles.adventureRosterRow}>
                    {heldBox(p)}
                  </li>
                ) : (
                  <li key={p.player._id} className={handles.adventureRosterRow}>
                    <AdventurePortrait
                      name={p.player.name}
                      image={p.player.image}
                      size="md"
                    />
                    <span className={handles.adventureRowText}>
                      <span className={handles.adventureRowName}>
                        {p.player.name}
                      </span>
                      <span className={handles.adventureRowMeta}>
                        {p.player.class} · Nv {p.player.level}
                        {p.player.ownerUsername &&
                          ` · ${p.player.ownerUsername}`}
                      </span>
                    </span>
                    <button
                      type="button"
                      className={handles.adventureIconButton}
                      onClick={() => onAskRemove(p.player._id)}
                      aria-label={`Remover ${p.player.name}`}
                      title="Remover do grupo"
                    >
                      <CloseIcon />
                    </button>
                  </li>
                )
              )}
            </ul>
            <ul className={handles.adventureChips} role="list">
              {participants.map((p) => (
                <li key={p.player._id} className={handles.adventureChipItem}>
                  <AdventurePortrait
                    name={p.player.name}
                    image={p.player.image}
                    size="sm"
                  />
                  <span
                    className={handles.adventureChipName}
                    title={p.player.name}
                  >
                    {p.player.name}
                  </span>
                  <button
                    type="button"
                    className={handles.adventureIconButton}
                    onClick={() => onAskRemove(p.player._id)}
                    aria-label={`Remover ${p.player.name}`}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
            {heldPerson && !confirming && (
              <div
                className={`${handles.adventureRosterRow} ${handles.adventureChipConfirm}`}
              >
                {heldBox(heldPerson)}
              </div>
            )}
            {confirming && (
              <div
                className={`${handles.adventureRosterRow} ${applyModifiers(handles.adventureRosterRow, 'confirm')} ${handles.adventureChipConfirm}`}
              >
                {confirmBox(confirming, false)}
              </div>
            )}
          </>
        )}
        <AdventureWatcherList watchers={watchers} onRemove={onRemoveWatcher} />
      </section>

      <section
        className={handles.adventurePicker}
        aria-label={mode === 'sheet' ? 'Fichas' : 'Jogadores'}
      >
        <div className={handles.adventureModes} role="group">
          {(['sheet', 'player'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={btn(mode === m ? 'primary' : 'secondary', 'sm')}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === 'sheet' ? 'Adicionar ficha' : 'Adicionar jogador'}
            </button>
          ))}
        </div>
        {notice && (
          <p className={handles.adventureNotice} role="alert">
            <AlertIcon />
            <span>
              <b>{notice.name} não entrou no grupo.</b> {notice.message} A lista
              abaixo já foi atualizada.
            </span>
          </p>
        )}
        {bulkNotice && (
          <p
            className={`${handles.adventureNotice}${
              bulkNotice.tone === 'success'
                ? ` ${applyModifiers(handles.adventureNotice, 'ok')}`
                : ''
            }`}
            role={bulkNotice.tone === 'error' ? 'alert' : 'status'}
          >
            {bulkNotice.tone === 'error' ? <AlertIcon /> : <CheckIcon />}
            <span>{bulkNotice.text}</span>
          </p>
        )}
        {mode === 'player' ? (
          <AdventureWatcherSearch
            onSearch={onSearchPlayers}
            onAdd={onAddWatchers}
            addedIds={watchers.map((w) => w.forumUserId)}
          />
        ) : (
          <>
            <ItemSearch
              label="Buscar ficha"
              placeholder="Buscar por personagem, classe ou jogador"
              value={query}
              onChange={onQuery}
            />

            {candidatesState === 'loading' || candidatesState === 'idle' ? (
              <div aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={handles.adventureCandidate}
                    aria-hidden="true"
                  >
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
                <p className={handles.adventureCount} role="status">
                  Carregando as fichas…
                </p>
              </div>
            ) : candidatesState === 'error' ? (
              <p className={handles.adventureEmptyList} role="alert">
                Não foi possível carregar as fichas.{' '}
                <button
                  type="button"
                  className={handles.adventureLinkButton}
                  onClick={onReloadCandidates}
                >
                  Tentar de novo
                </button>
              </p>
            ) : (
              <>
                <p className={handles.adventureCount}>
                  <b>{candidates.length}</b> fichas aprovadas · <b>{free}</b>{' '}
                  disponíveis
                </p>
                <div className={handles.adventureBulkBar}>
                  <span
                    className={handles.adventureBulkText}
                    aria-live="polite"
                  >
                    {chosen.length === 0
                      ? 'Marque as fichas para adicionar.'
                      : full
                        ? `${chosen.length} selecionadas (máximo por vez)`
                        : `${chosen.length} ${chosen.length === 1 ? 'selecionada' : 'selecionadas'}`}
                  </span>
                  <button
                    type="button"
                    className={btn('primary', 'sm')}
                    disabled={chosen.length === 0 || bulkPending}
                    aria-busy={bulkPending}
                    onClick={() => onAddMany(chosen)}
                  >
                    {bulkPending ? (
                      <>
                        <span className={handles.adventureSpinner} />{' '}
                        Adicionando…
                      </>
                    ) : (
                      <>
                        <PlusIcon aria-hidden="true" />
                        {chosen.length === 0
                          ? 'Adicionar fichas'
                          : `Adicionar ${chosen.length} ${chosen.length === 1 ? 'ficha' : 'fichas'}`}
                      </>
                    )}
                  </button>
                </div>
                <ul className={handles.adventureCandidates} role="list">
                  {usable.map(row)}
                </ul>
                {blocked.length > 0 && (
                  <>
                    <div className={handles.adventureDivider}>
                      Indisponíveis
                    </div>
                    <ul className={handles.adventureCandidates} role="list">
                      {blocked.map(row)}
                    </ul>
                  </>
                )}
                {usable.length + blocked.length === 0 && (
                  <p className={handles.adventureEmptyList}>
                    {query
                      ? `Nenhuma ficha com “${query}”.`
                      : 'Nenhuma ficha aprovada ainda.'}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
};

export default ParticipantPicker;
