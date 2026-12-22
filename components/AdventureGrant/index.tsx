'use client';

import type { ReactNode } from 'react';
import type {
  IAdventureView,
  ILedgerEntryView,
} from '@/services/adventure.service';
import { adventureLabel } from '@/lib/adventure';
import { splitLedgerByPost } from '@/lib/adventureGrantForm';
import { summarizeEntry } from '@/lib/adventureLedgerSummary';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useAdventureGrant } from './useAdventureGrant';
import { CheckIcon, LoadingIcon } from '../Icons';
import AdventureFrame from '../AdventureFrame';
import AdventureFrameHandles from '../AdventureFrame/handles';
import FinishMessage from '../FinishMessage';
import AdventureLedgerList from '../AdventureLedgerList';
import AdventureWatcherNote from '../AdventureWatcherNote';
import LevelUpButton from '../LevelUpButton';
import ItemEntryForm from './ItemEntryForm';
import LedgerSections from './LedgerSections';
import XpEntryForm from './XpEntryForm';
import AdventureGrantHandles from './handles';
import '@/styles/components/adventureGrant.scss';

interface IProps {
  kind: 'xp' | 'item';
  topicId: number;
  /** Forum post the entries are tied to. */
  post: number;
  /** Sheet id to open with only that sheet marked ('' for none). */
  only: string;
  /** Entry id to open for editing ('' for none). */
  edit?: string;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
}

const dateText = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR') : '';

/**
 * "Dar XP" and "Dar item": the narrator records, during the adventure, what
 * each character earned. Nothing reaches the sheets here; the finish
 * consolidates it. A full page inside the forum's modal, with the same frame
 * as the finish screen (bar, main column, side receipt).
 */
const AdventureGrant = ({
  kind,
  topicId,
  post,
  only,
  edit = '',
  forumOrigin,
  initialAdventure,
}: IProps) => {
  const frame = useCssHandles(AdventureFrameHandles);
  const shared = useCssHandles(AdventureGrantHandles);
  const g = useAdventureGrant({
    kind,
    topicId,
    forumOrigin,
    initialAdventure,
    initialEditId: edit,
  });

  const adventure = g.adventure;
  const label = kind === 'xp' ? 'Dar XP' : 'Dar item';
  const title = adventureLabel(topicId, adventure?.topicTitle);
  const subLine = adventure
    ? `narrador ${adventure.narrator.username} · post #${post}`
    : `post #${post}`;

  const page = (sub: string, content: ReactNode, name = label) => (
    <AdventureFrame title={name} sub={sub}>
      {content}
    </AdventureFrame>
  );
  const centered = (content: ReactNode) => (
    <div className={frame.adventureFramePage}>{content}</div>
  );
  const closeButton = (variant: 'primary' | 'secondary' = 'secondary') => (
    <LevelUpButton variant={variant} onClick={g.closeModal}>
      Fechar
    </LevelUpButton>
  );
  const heading = `${label} · ${title}`;
  const publicList = (empty: string) => (
    <AdventureLedgerList
      entries={splitLedgerByPost(g.ledger, post).here}
      canEdit={false}
      emptyText={empty}
    />
  );

  // ── Loading and errors ───────────────────────────────────

  if (g.phase === 'loading' && g.identityState === 'failed') {
    return page(
      'Não foi possível identificar',
      centered(
        <FinishMessage
          title="Não foi possível identificar sua conta do fórum"
          text="O fórum não confirmou quem está lendo. Verifique se você está conectado e tente de novo."
        >
          <div className={frame.adventureFrameActions}>
            {closeButton()}
            <LevelUpButton variant="primary" onClick={g.refresh}>
              Tentar de novo
            </LevelUpButton>
          </div>
        </FinishMessage>
      )
    );
  }

  if (g.phase === 'loading') {
    return page(
      'Carregando…',
      centered(
        <div className={frame.adventureFrameCard} aria-busy="true">
          <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
          <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
          <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
          <p className={frame.adventureFrameStatus} role="status">
            <LoadingIcon className={frame.adventureFrameSpin} />
            Conferindo quem está lendo no fórum…
          </p>
        </div>
      )
    );
  }

  if (g.phase === 'error') {
    return page(
      'Não foi possível carregar',
      centered(
        <FinishMessage
          title="Não foi possível carregar a aventura"
          text="Verifique a conexão e tente de novo."
        >
          <div className={frame.adventureFrameActions}>
            {closeButton()}
            <LevelUpButton variant="primary" onClick={g.reload}>
              Tentar de novo
            </LevelUpButton>
          </div>
        </FinishMessage>
      )
    );
  }

  if (!adventure) {
    return page(
      title,
      centered(
        <FinishMessage
          title="Aventura ainda não iniciada"
          text="Não há grupo para receber lançamentos. O narrador inicia a aventura no primeiro post do tópico, pelo quadro da aventura."
        >
          <div className={frame.adventureFrameActions}>{closeButton()}</div>
        </FinishMessage>
      )
    );
  }

  // ── Read-only: finished, or not the narrator ─────────────

  if (adventure.status === 'finished') {
    const round = splitLedgerByPost(g.ledger, post).here.find(
      (e) => e.settledRound !== undefined
    )?.settledRound;
    return page(
      `finalizada em ${dateText(adventure.finishedAt)} · post #${post}`,
      centered(
        <div
          className={`${frame.adventureFrameCard} ${shared.adventureGrantReadOnly}`}
        >
          <div className={frame.adventureFrameMeta}>
            <span className={frame.adventureFrameSeal}>
              <CheckIcon />
              Finalizada
            </span>
            <span className={frame.adventureFrameNote}>
              em {dateText(adventure.finishedAt)} · narrador{' '}
              {adventure.narrator.username}
            </span>
          </div>
          <h2 className={frame.adventureFrameCardTitle}>
            {round !== undefined
              ? `Os lançamentos deste post foram consolidados na rodada ${round}`
              : 'Esta aventura já foi finalizada'}
          </h2>
          {publicList('Nada foi lançado neste post.')}
          <p className={frame.adventureFrameNote}>
            Já estão nas fichas. Para lançar mais, um admin reabre a aventura.
          </p>
          <div className={frame.adventureFrameActions}>
            {closeButton('primary')}
          </div>
        </div>
      ),
      heading
    );
  }

  if (!g.canEdit) {
    const noun = kind === 'xp' ? 'XP' : 'itens';
    return page(
      subLine,
      centered(
        <div
          className={`${frame.adventureFrameCard} ${shared.adventureGrantReadOnly}`}
        >
          <h2 className={frame.adventureFrameCardTitle}>
            {kind === 'xp'
              ? 'Só o narrador registra XP aqui'
              : 'Só o narrador registra itens aqui'}
          </h2>
          <p className={frame.adventureFrameNote}>
            {g.me
              ? `Quem registra é ${adventure.narrator.username}, que narra ${title}, ou um admin. `
              : `Quem registra é ${adventure.narrator.username}, que narra ${title}, ou um admin. Não foi possível identificar a sua conta do fórum: entre no fórum e abra esta tela de novo. `}
            Os lançamentos de {noun} deste post são públicos:
          </p>
          {publicList('Nada foi lançado neste post ainda.')}
          <div className={frame.adventureFrameActions}>{closeButton()}</div>
        </div>
      ),
      heading
    );
  }

  if (!g.participants.length) {
    return page(
      subLine,
      centered(
        <FinishMessage
          title="O grupo está vazio"
          text={`Não há para quem registrar ${kind === 'xp' ? 'XP' : 'itens'}. Adicione os personagens pelo quadro da aventura, no primeiro post do tópico, e abra esta tela de novo.`}
        >
          <AdventureWatcherNote watchers={adventure.watchers} />
          <div className={frame.adventureFrameActions}>{closeButton()}</div>
        </FinishMessage>
      ),
      heading
    );
  }

  // ── Saved ────────────────────────────────────────────────

  if (g.saved) {
    return page(
      subLine,
      centered(
        <div className={frame.adventureFrameCard}>
          <div className={frame.adventureFrameHero}>
            <span aria-hidden="true">◆</span>
            <h2>
              {g.saved.edited
                ? 'Lançamento atualizado'
                : 'Lançamento registrado'}
            </h2>
            <p role="status">
              {summarizeEntry(g.saved.entry)}. Fica em aberto até a finalização;
              o cartão do post #{post} já mostra.
            </p>
          </div>
          {g.saved.dropped.length > 0 && (
            <p className={frame.adventureFrameNote} role="status">
              {g.saved.dropped.join(', ')}{' '}
              {g.saved.dropped.length === 1
                ? 'não recebe nada e ficou de fora do lançamento.'
                : 'não recebem nada e ficaram de fora do lançamento.'}
            </p>
          )}
          <div className={frame.adventureFrameActions}>
            <LevelUpButton onClick={g.another}>Registrar outro</LevelUpButton>
            {closeButton('primary')}
          </div>
        </div>
      ),
      heading
    );
  }

  // ── The form ─────────────────────────────────────────────

  const ledgerSections = (
    <LedgerSections
      ledger={g.ledger}
      post={post}
      canEdit
      editingId={g.editingId}
      editableKind={kind}
      onEdit={g.startEdit}
      onDelete={g.remove}
    />
  );
  const common = {
    post,
    only,
    people: g.participants,
    editing: g.editing,
    editingGone: g.editingGone,
    conflict: g.conflict,
    reloading: g.reloading,
    onReload: () => void g.reloadAdventure(),
    onSave: g.save,
    onSaved: (entry: ILedgerEntryView, dropped: string[] = []) =>
      g.setSaved({ entry, edited: !!g.editing, dropped }),
    onCancel: g.editingId ? g.stopEdit : g.closeModal,
    children: (
      <>
        <AdventureWatcherNote watchers={adventure.watchers} />
        {ledgerSections}
      </>
    ),
  };
  const formKey = `${g.formKey}-${g.editingId ?? 'new'}`;
  const sub = `narrador ${adventure.narrator.username} · lançamento preso ao post #${post} · entra ${
    kind === 'xp' ? 'nas fichas' : 'no inventário'
  } só ao finalizar`;

  return page(
    sub,
    kind === 'xp' ? (
      <XpEntryForm key={formKey} {...common} />
    ) : (
      <ItemEntryForm key={formKey} {...common} ledgerCount={g.ledger.length} />
    ),
    heading
  );
};

export default AdventureGrant;
