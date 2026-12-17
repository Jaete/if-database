'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { IAdventureView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { adventureLabel } from '@/lib/adventure';
import { rangeText, receiptValue } from '@/lib/adventureFinish';
import { XP_CATEGORIES, formatXp, xpProgress } from '@/lib/xp';
import { useAdventureFinish } from './useAdventureFinish';
import { AlertIcon, ArrowLeftIcon, CheckIcon, LoadingIcon } from '../Icons';
import LevelUpButton from '../LevelUpButton';
import XpFreeValue from '../XpFreeValue';
import XpLines from '../XpLines';
import XpSources from '../XpSources';
import FinishMessage from './FinishMessage';
import OutcomeList from './OutcomeList';
import type { IOutcomeRow } from './OutcomeList';
import TargetRow from './TargetRow';
import AdventureFinishHandles from './handles';
import '@/styles/components/adventureFinish.scss';

interface IProps {
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
  /** XP pool of each sheet by id, read on the server. */
  pools: Record<string, number>;
}

// The group has no correction (negative XP goes through the sheet).
const CATEGORIES = XP_CATEGORIES.filter(([key]) => key !== 'correcao');

const dateText = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR') : '';

/**
 * The adventure finish screen, a full page inside the forum's modal: the
 * sheet's "Conceder XP" applied to the whole group. It reads who is looking
 * through the forum handshake and only lets the adventure's narrator (or an
 * admin) finish it.
 */
const AdventureFinish = ({
  topicId,
  forumOrigin,
  initialAdventure,
  pools,
}: IProps) => {
  const handles = useCssHandles(AdventureFinishHandles);
  const f = useAdventureFinish({
    topicId,
    forumOrigin,
    initialAdventure,
    pools,
  });
  const confirmRef = useRef<HTMLDivElement>(null);

  const adventure = f.adventure;
  const title = adventureLabel(topicId, adventure?.topicTitle);
  const sending = f.step === 'sending';

  // Move focus into the confirmation when it opens.
  useEffect(() => {
    if (f.step === 'confirm')
      confirmRef.current?.focus({ preventScroll: true });
  }, [f.step]);

  const bar = (sub: string) => (
    <div className={handles.adventureFinishBar}>
      <span className={handles.adventureFinishBarFor}>
        <b>Finalizar aventura</b>
        <span>{sub}</span>
      </span>
      <span className={handles.adventureFinishBarEsc}>Esc fecha</span>
    </div>
  );

  const page = (sub: string, content: ReactNode) => (
    <div className={handles.adventureFinish}>
      {bar(sub)}
      <div className={handles.adventureFinishPage}>{content}</div>
    </div>
  );

  const closeButton = (variant: 'primary' | 'secondary' = 'secondary') => (
    <LevelUpButton variant={variant} onClick={f.closeModal}>
      Fechar
    </LevelUpButton>
  );

  // ── Loading and errors ───────────────────────────────────

  const subLine = adventure
    ? `${title} · narrador ${adventure.narrator.username}`
    : title;

  if (f.phase === 'loading' && f.identityState === 'failed') {
    return page(
      'Não foi possível identificar',
      <FinishMessage
        title="Não foi possível identificar sua conta do fórum"
        text="O fórum não confirmou quem está lendo. Verifique se você está conectado e tente de novo."
      >
        <div className={handles.adventureFinishActions}>
          {closeButton()}
          <LevelUpButton variant="primary" onClick={f.refresh}>
            Tentar de novo
          </LevelUpButton>
        </div>
      </FinishMessage>
    );
  }

  if (f.phase === 'loading') {
    return page(
      initialAdventure ? subLine : 'Carregando…',
      <div className={handles.adventureFinishCard} aria-busy="true">
        <div className={handles.adventureFinishSkeleton} aria-hidden="true" />
        <div className={handles.adventureFinishSkeleton} aria-hidden="true" />
        <div className={handles.adventureFinishSkeleton} aria-hidden="true" />
        <p className={handles.adventureFinishStatus} role="status">
          <LoadingIcon className={handles.adventureFinishSpin} />
          Conferindo quem está lendo no fórum…
        </p>
      </div>
    );
  }

  if (f.phase === 'error') {
    return page(
      'Não foi possível carregar',
      <FinishMessage
        title="Não foi possível carregar a aventura"
        text="Verifique a conexão e tente de novo."
      >
        <div className={handles.adventureFinishActions}>
          {closeButton()}
          <LevelUpButton variant="primary" onClick={f.reload}>
            Tentar de novo
          </LevelUpButton>
        </div>
      </FinishMessage>
    );
  }

  if (!adventure) {
    return page(
      title,
      <FinishMessage
        title="Aventura ainda não iniciada"
        text="Não há grupo para finalizar. O narrador inicia a aventura no primeiro post do tópico, pelo quadro da aventura."
      >
        <div className={handles.adventureFinishActions}>{closeButton()}</div>
      </FinishMessage>
    );
  }

  // ── Finished: the summary (just now, or opened later) ────

  if (adventure.status === 'finished') {
    const unsettled = adventure.participants.filter(
      (p) => p.xpStatus === 'failed' || p.xpStatus === 'pending'
    );
    const rows: IOutcomeRow[] = adventure.participants.map((p) => {
      const id = p.player._id;
      const level = f.granted[id];
      const base = {
        id,
        name: p.player.name,
        image: p.player.image,
        sub: p.player.ownerUsername,
      };
      if (p.xpStatus === 'failed') {
        return {
          ...base,
          amount: 'Falhou, nada gravado',
          note: p.xpError,
          tone: 'fail' as const,
        };
      }
      if (p.xpStatus === 'pending') {
        return {
          ...base,
          amount: 'Não confirmado',
          note: p.xpError,
          tone: 'fail' as const,
        };
      }
      const xp = p.xpAwarded ?? 0;
      return {
        ...base,
        amount: xp ? `+${formatXp(xp)} XP` : 'sem XP',
        note: level?.canLevelUp
          ? `liberou o nível ${level.earnedLevel}`
          : undefined,
        tone: xp ? undefined : ('zero' as const),
      };
    });
    const delivered = adventure.participants.reduce(
      (sum, p) => (p.xpStatus === 'granted' ? sum + (p.xpAwarded ?? 0) : sum),
      0
    );

    return page(
      `${title} · finalizada em ${dateText(adventure.finishedAt)}`,
      <div className={handles.adventureFinishCard}>
        {unsettled.length > 0 ? (
          <div className={handles.adventureFinishBanner} role="alert">
            <AlertIcon />
            <div>
              <b>
                {unsettled.length} de {adventure.participants.length}{' '}
                {adventure.participants.length === 1
                  ? 'personagem não recebeu'
                  : 'personagens não receberam'}{' '}
                XP.
              </b>{' '}
              A aventura já está finalizada e quem recebeu não é tocado de novo.{' '}
              {f.canEdit ? 'Tente de novo só para os que faltam.' : ''}
            </div>
          </div>
        ) : f.justFinished ? (
          <div className={handles.adventureFinishHero}>
            <span aria-hidden="true">◆</span>
            <h2>Aventura finalizada</h2>
            <p role="status">
              {formatXp(delivered)} XP entregues. Cada jogador vê o aviso na
              ficha e sobe de nível por lá.
            </p>
          </div>
        ) : (
          <>
            <div className={handles.adventureFinishMeta}>
              <span className={handles.adventureFinishSeal}>
                <CheckIcon />
                Finalizada
              </span>
              <span className={handles.adventureFinishNote}>
                em {dateText(adventure.finishedAt)} · narrador{' '}
                {adventure.narrator.username} · motivo: {f.reason}
              </span>
            </div>
            <h2 className={handles.adventureFinishCardTitle}>
              Esta aventura já foi finalizada
            </h2>
          </>
        )}
        <OutcomeList rows={rows} />
        {f.retryError && (
          <p className={handles.adventureFinishError} role="alert">
            {f.retryError}
          </p>
        )}
        {f.reopenError && (
          <p className={handles.adventureFinishError} role="alert">
            {f.reopenError}
          </p>
        )}
        <div className={handles.adventureFinishActions}>
          {f.isAdmin && !f.justFinished && (
            <LevelUpButton disabled={f.reopening} onClick={f.reopen}>
              {f.reopening ? 'Reabrindo…' : 'Reabrir aventura'}
            </LevelUpButton>
          )}
          {unsettled.length > 0 && f.canEdit && (
            <LevelUpButton
              variant="primary"
              disabled={f.retrying}
              onClick={f.retry}
            >
              {f.retrying && (
                <LoadingIcon className={handles.adventureFinishSpin} />
              )}
              {f.retrying
                ? 'Reenviando…'
                : `Tentar de novo para ${unsettled.length}`}
            </LevelUpButton>
          )}
          {closeButton(unsettled.length > 0 ? 'secondary' : 'primary')}
        </div>
        {f.isAdmin && !f.justFinished && (
          <p
            className={`${handles.adventureFinishNote} ${handles.adventureFinishDetails}`}
          >
            Só admin. Reabrir volta o grupo para “em andamento”; a XP já
            entregue fica nas fichas, e finalizar de novo concede a XP outra
            vez.
          </p>
        )}
      </div>
    );
  }

  // ── Active: who may finish ───────────────────────────────

  if (!f.canFinish) {
    return page(
      subLine,
      <FinishMessage
        title="Só o narrador finaliza esta aventura"
        text={
          f.me
            ? `Quem finaliza é ${adventure.narrator.username}, que narra ${title}, ou um admin. Você pode acompanhar o grupo no primeiro post do tópico.`
            : `Quem finaliza é ${adventure.narrator.username}, que narra ${title}, ou um admin. Não foi possível identificar a sua conta do fórum: entre no fórum e abra esta tela de novo.`
        }
      >
        <div className={handles.adventureFinishActions}>{closeButton()}</div>
      </FinishMessage>
    );
  }

  if (!adventure.participants.length) {
    return page(
      subLine,
      <FinishMessage
        title="O grupo está vazio"
        text="Adicione ao menos um personagem pelo quadro da aventura, no primeiro post do tópico, antes de finalizar."
      >
        <div className={handles.adventureFinishActions}>{closeButton()}</div>
      </FinishMessage>
    );
  }

  // ── Confirmation ─────────────────────────────────────────

  const label = f.groupTotal === 0 ? 'Finalizar sem XP' : 'Finalizar e dar XP';
  const headSub = `${title} · narrador ${adventure.narrator.username} · ${f.targets.length} ${
    f.targets.length === 1 ? 'personagem' : 'personagens'
  }`;

  if (f.step !== 'form') {
    const rows: IOutcomeRow[] = f.targets.map((t, i) => {
      const p = adventure.participants[i];
      const v = f.values[i];
      const xp = 'n' in v ? v.n : 0;
      const earned = xpProgress(t.level, t.xp + xp).earned;
      return {
        id: t.id,
        name: t.name,
        image: p.player.image,
        sub: p.player.ownerUsername,
        amount: xp ? `+${formatXp(xp)} XP` : '0 XP',
        note: earned > t.level ? `sobe para o nível ${earned}` : undefined,
        tone: xp ? undefined : 'zero',
      };
    });
    return (
      <div className={handles.adventureFinish}>
        {bar(headSub)}
        <div className={handles.adventureFinishPage}>
          <div
            ref={confirmRef}
            tabIndex={-1}
            className={handles.adventureFinishCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="adventure-finish-confirm-title"
          >
            <h2
              id="adventure-finish-confirm-title"
              className={handles.adventureFinishCardTitle}
            >
              Finalizar {title}
              {f.groupTotal
                ? ` e conceder ${formatXp(f.groupTotal)} XP?`
                : ' sem XP?'}
            </h2>
            <dl className={handles.adventureFinishDetails}>
              <dt>Motivo</dt>
              <dd>{f.reason}</dd>
              <dt>Fontes</dt>
              <dd>{f.lines.map((l) => l.line).join(', ') || 'nenhuma'}</dd>
              <dt>Depois</dt>
              <dd>
                O grupo não muda mais e as fichas ficam livres para outras
                aventuras.
              </dd>
            </dl>
            <OutcomeList rows={rows} />
            {f.error && (
              <p className={handles.adventureFinishError} role="alert">
                {f.error}
              </p>
            )}
            <div className={handles.adventureFinishActions}>
              <LevelUpButton
                disabled={sending}
                onClick={() => f.setStep('form')}
              >
                <ArrowLeftIcon width={14} height={14} />
                Voltar ao recibo
              </LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={sending}
                onClick={f.send}
              >
                {sending && (
                  <LoadingIcon className={handles.adventureFinishSpin} />
                )}
                {sending ? 'Finalizando…' : label}
              </LevelUpButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── The receipt ──────────────────────────────────────────

  const adjusted = Object.keys(f.adjust).length;
  return (
    <div className={handles.adventureFinish}>
      {bar(headSub)}
      <div className={handles.adventureFinishBody}>
        <div className={handles.adventureFinishMain}>
          <section>
            <h2>De onde vem a experiência</h2>
            <p className={handles.adventureFinishLead}>
              O recibo vale para o grupo todo. Toque numa fonte para somar; dá
              para juntar várias, por exemplo a missão e as criaturas que caíram
              nela.
            </p>
            <XpSources
              targets={f.targets}
              categories={CATEGORIES}
              initialCategory="missoes"
              raidParticipants={f.targets.length}
              onAdd={f.addLine}
            />
          </section>
          <section>
            <h2>
              Quem recebe
              <small>
                {f.targets.length}{' '}
                {f.targets.length === 1 ? 'personagem' : 'personagens'} · prévia
                da barra de XP
              </small>
            </h2>
            <div className={handles.adventureFinishWho}>
              {f.targets.map((t, i) => {
                const p = adventure.participants[i];
                return (
                  <TargetRow
                    key={t.id}
                    target={t}
                    image={p.player.image}
                    className={p.player.class}
                    ownerUsername={p.player.ownerUsername}
                    value={f.values[i]}
                    receiptValue={receiptValue(f.lines, t.level)}
                    adjustment={f.adjust[t.id]}
                    disabled={false}
                    onAdjustStart={() =>
                      f.setAdjustment(
                        t.id,
                        String('n' in f.values[i] ? f.values[i].n : 0)
                      )
                    }
                    onAdjustChange={(text) => f.setAdjustment(t.id, text)}
                    onAdjustReset={() => f.clearAdjustment(t.id)}
                  />
                );
              })}
            </div>
          </section>
        </div>
        <aside className={handles.adventureFinishReceipt} aria-label="Recibo">
          <div className={handles.adventureFinishReceiptIn}>
            <h3>Recibo do grupo</h3>
            <XpLines
              items={f.lines.map((l) => {
                const vals = f.targets.map((t) => receiptValue([l], t.level));
                return {
                  label: l.line,
                  amount: rangeText(Math.min(...vals), Math.max(...vals)),
                  note: l.creature ? 'varia com o nível de cada um' : undefined,
                };
              })}
              emptyText="Nenhuma fonte ainda. Sem fontes, a aventura fecha com 0 XP."
              onRemove={f.removeLine}
            />
            <XpFreeValue
              allowNegative={false}
              onAdd={(value) => f.addLine({ line: 'Valor livre', value })}
            />
            <div className={handles.adventureFinishTotal}>
              <span>Por personagem</span>
              <div>
                <b>{rangeText(f.range.min, f.range.max)}</b>
                <small>{formatXp(f.groupTotal)} XP no grupo</small>
              </div>
            </div>
            <div className={handles.adventureFinishReasonBox}>
              <span>Motivo · aparece no diário de cada ficha</span>
              <p>{f.reason}</p>
            </div>
            <div className={handles.adventureFinishSummary}>
              <span>
                <b>{f.receivers}</b> de {f.targets.length} recebem XP
              </span>
              {f.levelUps > 0 && (
                <span
                  className={applyModifiers(
                    handles.adventureFinishSummary,
                    'up'
                  )}
                >
                  {f.levelUps} {f.levelUps === 1 ? 'sobe' : 'sobem'} de nível
                </span>
              )}
              {adjusted > 0 && <span>{adjusted} com valor ajustado</span>}
            </div>
          </div>
          <div className={handles.adventureFinishFoot}>
            <div className={handles.adventureFinishFootBtns}>
              <LevelUpButton size="lg" onClick={f.closeModal}>
                Cancelar
              </LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={f.invalid}
                onClick={f.review}
              >
                {label}
              </LevelUpButton>
            </div>
            <small
              className={`${handles.adventureFinishFootHint}${
                f.invalid
                  ? ` ${applyModifiers(handles.adventureFinishFootHint, 'error')}`
                  : ''
              }`}
            >
              {f.invalid
                ? 'Corrija os valores marcados.'
                : f.groupTotal === 0
                  ? 'Ninguém recebe XP. Você confirma na próxima tela.'
                  : 'Você confirma na próxima tela.'}
            </small>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default AdventureFinish;
