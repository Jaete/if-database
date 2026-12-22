'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { IAdventureView } from '@/services/adventure.service';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { adventureLabel } from '@/lib/adventure';
import { rangeText } from '@/lib/adventureFinish';
import {
  forumPostUrl,
  formatAdventureDate,
  lootAmountLabel,
  payoutState,
  reopenBlockedReason,
} from '@/lib/adventureFormat';
import { XP_CATEGORIES, formatXp, xpProgress } from '@/lib/xp';
import { useAdventureFinish } from './useAdventureFinish';
import { AlertIcon, ArrowLeftIcon, CheckIcon, LoadingIcon } from '../Icons';
import AdventureFrame from '../AdventureFrame';
import AdventureFrameHandles from '../AdventureFrame/handles';
import FinishMessage from '../FinishMessage';
import AdventureWatcherNote from '../AdventureWatcherNote';
import LevelUpButton from '../LevelUpButton';
import XpSources from '../XpSources';
import LedgerReview from './LedgerReview';
import OutcomeTable from './OutcomeTable';
import type { IOutcomeLine, IOutcomeRow } from './OutcomeTable';
import Receipt from './Receipt';
import TargetRow from './TargetRow';
import AdventureFinishHandles from './handles';
import '@/styles/components/adventureFinish.scss';

interface IProps {
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
  /** XP pool of each sheet by id, read on the server. */
  pools: Record<string, number>;
  /** Forum post the finish was started from (kept on the round), or 0. */
  post?: number;
}

// The group has no correction (negative XP goes through the sheet).
const CATEGORIES = XP_CATEGORIES.filter(([key]) => key !== 'correcao');

const MODAL_TITLE_ID = 'adventure-finish-confirm-title';

const people = (n: number) => `${n} ${n === 1 ? 'personagem' : 'personagens'}`;

/**
 * The adventure finish screen, a full page inside the forum's modal: the
 * ledger kept during the adventure, the closing XP, the mission gil and the
 * free bonus, consolidated into one delivery. It reads who is looking through
 * the forum handshake and only lets the adventure's narrator (or an admin)
 * finish it.
 */
const AdventureFinish = ({
  topicId,
  forumOrigin,
  initialAdventure,
  pools,
  post = 0,
}: IProps) => {
  const handles = useCssHandles(AdventureFinishHandles);
  const frame = useCssHandles(AdventureFrameHandles);
  const f = useAdventureFinish({
    topicId,
    forumOrigin,
    initialAdventure,
    pools,
    post,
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

  const page = (sub: string, content: ReactNode) => (
    <AdventureFrame title="Finalizar aventura" sub={sub}>
      <div className={frame.adventureFramePage}>{content}</div>
    </AdventureFrame>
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
        <div className={frame.adventureFrameActions}>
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
      <div className={frame.adventureFrameCard} aria-busy="true">
        <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
        <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
        <div className={frame.adventureFrameSkeleton} aria-hidden="true" />
        <p className={frame.adventureFrameStatus} role="status">
          <LoadingIcon className={frame.adventureFrameSpin} />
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
        <div className={frame.adventureFrameActions}>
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
        <div className={frame.adventureFrameActions}>{closeButton()}</div>
      </FinishMessage>
    );
  }

  // ── Finished: the summary (just now, or opened later) ────

  if (adventure.status === 'finished') {
    const parts = adventure.participants;
    const unsettled = parts.filter((p) => {
      const state = payoutState(p);
      return state === 'failed' || state === 'pending';
    });
    const xpBad = parts.filter(
      (p) => p.xpStatus === 'failed' || p.xpStatus === 'pending'
    );
    const lootBad = parts.filter(
      (p) => p.lootStatus === 'failed' || p.lootStatus === 'pending'
    );

    const rows: IOutcomeRow[] = parts.map((p) => {
      const id = p.player._id;
      const level = f.granted[id];
      const xp: IOutcomeLine[] =
        p.xpStatus === 'failed'
          ? [
              { text: 'Falhou, nada gravado', tone: 'bad' },
              ...(p.xpError
                ? [{ text: p.xpError, tone: 'note' as const }]
                : []),
            ]
          : p.xpStatus === 'pending'
            ? [{ text: 'Não confirmado', tone: 'bad' }]
            : (p.xpAwarded ?? 0) > 0
              ? [
                  {
                    text: `✓ +${formatXp(p.xpAwarded ?? 0)} XP`,
                    tone: 'ok' as const,
                  },
                  ...(level?.canLevelUp
                    ? [
                        {
                          text: `liberou o nível ${level.earnedLevel}`,
                          tone: 'note' as const,
                        },
                      ]
                    : []),
                ]
              : [{ text: 'sem XP', tone: 'zero' }];
      const amount = lootAmountLabel(p);
      const loot: IOutcomeLine[] =
        p.lootStatus === 'failed'
          ? [
              { text: 'Falhou, nada gravado', tone: 'bad' },
              ...(p.lootError
                ? [{ text: p.lootError, tone: 'note' as const }]
                : []),
            ]
          : p.lootStatus === 'pending'
            ? [{ text: 'Não confirmado', tone: 'bad' }]
            : p.lootStatus === 'granted'
              ? [{ text: `✓ ${amount || 'entregue'}`, tone: 'ok' }]
              : [{ text: 'sem itens nem gil', tone: 'zero' }];
      return {
        id,
        name: p.player.name,
        image: p.player.image,
        sub: p.player.ownerUsername,
        xp,
        loot,
      };
    });

    const delivered = {
      xp: parts.reduce(
        (n, p) => (p.xpStatus === 'granted' ? n + (p.xpAwarded ?? 0) : n),
        0
      ),
      items: parts.reduce(
        (n, p) =>
          p.lootStatus === 'granted'
            ? n + (p.itemsAwarded ?? []).reduce((m, i) => m + i.qty, 0)
            : n,
        0
      ),
      gil: parts.reduce(
        (n, p) => (p.lootStatus === 'granted' ? n + (p.gilAwarded ?? 0) : n),
        0
      ),
    };
    const deliveredText = [
      delivered.xp ? `${formatXp(delivered.xp)} XP` : '',
      delivered.items
        ? `${formatXp(delivered.items)} ${delivered.items === 1 ? 'item' : 'itens'}`
        : '',
      delivered.gil ? `${formatXp(delivered.gil)} gil` : '',
    ].filter(Boolean);
    const settledCount = adventure.ledger.filter(
      (e) => e.settledRound === adventure.round
    ).length;
    const retriable = unsettled.length > 0;
    const date = formatAdventureDate(adventure.finishedAt);

    return page(
      `${title} · finalizada em ${date} · rodada ${adventure.round}`,
      <div className={frame.adventureFrameCard}>
        {unsettled.length > 0 ? (
          <div className={handles.adventureFinishBanner} role="alert">
            <AlertIcon />
            <div>
              <b>
                {unsettled.length} de {people(parts.length)}{' '}
                {unsettled.length === 1 ? 'não recebeu' : 'não receberam'}{' '}
                {xpBad.length && lootBad.length
                  ? 'a XP, os itens e o gil'
                  : xpBad.length
                    ? 'a XP'
                    : 'os itens e o gil'}
                .
              </b>{' '}
              {xpBad.length === 0 && 'A XP de todos foi entregue. '}
              {lootBad.length === 0 &&
                xpBad.length > 0 &&
                'Os itens e o gil de todos foram entregues. '}
              A aventura já está finalizada e o que foi entregue não é tocado de
              novo. {f.canEdit ? 'Tente de novo só o que falta.' : ''}
            </div>
          </div>
        ) : f.justFinished ? (
          <div className={frame.adventureFrameHero}>
            <span aria-hidden="true">◆</span>
            <h2>Aventura finalizada</h2>
            <p role="status">
              {deliveredText.length
                ? `${deliveredText.join(', ').replace(/, ([^,]*)$/, ' e $1')} entregues. `
                : 'Nada a entregar neste fechamento. '}
              Cada jogador vê o aviso na ficha e sobe de nível por lá.
            </p>
          </div>
        ) : (
          <>
            <div className={frame.adventureFrameMeta}>
              <span className={frame.adventureFrameSeal}>
                <CheckIcon />
                Finalizada
              </span>
              <span className={frame.adventureFrameNote}>
                em {date} · rodada {adventure.round} · narrador{' '}
                {adventure.narrator.username}
              </span>
            </div>
            <h2 className={frame.adventureFrameCardTitle}>
              Esta aventura já foi finalizada
            </h2>
            <p className={frame.adventureFrameNote}>
              {[
                people(parts.length),
                ...deliveredText,
                `${settledCount} ${settledCount === 1 ? 'lançamento consolidado' : 'lançamentos consolidados'}`,
              ].join(' · ')}
            </p>
          </>
        )}
        <OutcomeTable rows={rows} labels={{ xp: 'XP', loot: 'Itens e gil' }} />
        {f.retryError && (
          <p className={frame.adventureFrameError} role="alert">
            {f.retryError}
          </p>
        )}
        {f.reopenError && (
          <p className={frame.adventureFrameError} role="alert">
            {f.reopenError}
          </p>
        )}
        <div className={frame.adventureFrameActions}>
          {f.isAdmin && !f.justFinished && (
            <LevelUpButton
              disabled={f.reopening || retriable}
              onClick={f.reopen}
            >
              {f.reopening ? 'Reabrindo…' : 'Reabrir aventura'}
            </LevelUpButton>
          )}
          {retriable && f.canEdit && (
            <LevelUpButton
              variant="primary"
              disabled={f.retrying}
              onClick={f.retry}
            >
              {f.retrying && (
                <LoadingIcon className={frame.adventureFrameSpin} />
              )}
              {f.retrying
                ? 'Reenviando…'
                : `Tentar de novo para ${unsettled.length}`}
            </LevelUpButton>
          )}
          {closeButton(retriable ? 'secondary' : 'primary')}
        </div>
        {retriable && f.canEdit && (
          <p className={frame.adventureFrameNote}>
            “Tentar de novo” cobre XP, itens e gil: reenvia só o que está como
            falhou ou não confirmado, de qualquer um dos três.
          </p>
        )}
        {f.isAdmin && !f.justFinished && (
          <p
            className={`${frame.adventureFrameNote} ${handles.adventureFinishDetails}`}
          >
            Só admin. Reabrir volta o grupo para “em andamento” e abre a rodada{' '}
            {adventure.round + 1}. O que já foi entregue fica nas fichas e os
            lançamentos consolidados não são pagos de novo: a próxima
            finalização entrega só os lançamentos novos e o fechamento que você
            der nela.
            {retriable && ` ${reopenBlockedReason(true)}`}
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
        <div className={frame.adventureFrameActions}>{closeButton()}</div>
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
        <AdventureWatcherNote watchers={adventure.watchers} />
        <div className={frame.adventureFrameActions}>{closeButton()}</div>
      </FinishMessage>
    );
  }

  // ── Confirmation ─────────────────────────────────────────

  const plan = f.plan;
  const label = plan.hasRewards
    ? 'Finalizar e entregar'
    : 'Finalizar sem recompensas';
  const headSub = `${title} · narrador ${adventure.narrator.username} · ${people(f.targets.length)} · rodada ${adventure.round + 1}`;

  if (f.step !== 'form') {
    const rows: IOutcomeRow[] = f.targets.map((t, i) => {
      const p = adventure.participants[i];
      const person = plan.people[i];
      const earned = xpProgress(t.level, t.xp + person.xpTotal).earned;
      return {
        id: t.id,
        name: t.name,
        image: p.player.image,
        sub: p.player.ownerUsername,
        xp: [
          person.xpTotal
            ? { text: `+${formatXp(person.xpTotal)}`, tone: 'ok' as const }
            : { text: '0', tone: 'zero' as const },
          ...(earned > t.level
            ? [{ text: `sobe para o ${earned}`, tone: 'note' as const }]
            : []),
        ],
        loot: [
          person.items.length
            ? {
                text: person.items.map((x) => `${x.qty}× ${x.name}`).join(', '),
                tone: 'note' as const,
              }
            : { text: '—', tone: 'zero' as const },
        ],
        gil: [
          person.gilTotal
            ? { text: formatXp(person.gilTotal), tone: 'ok' as const }
            : { text: '—', tone: 'zero' as const },
        ],
      };
    });
    const adjustedGil = plan.people
      .filter((p) => p.gilAdjusted)
      .map(
        (p) => `${p.name.split(' ')[0]} ajustado para ${formatXp(p.missionGil)}`
      );
    const missionGil = Number(f.gilAll.replace(/\./g, '')) || 0;
    return (
      <AdventureFrame title="Finalizar aventura" sub={headSub}>
        <div className={frame.adventureFramePage}>
          <div
            ref={confirmRef}
            tabIndex={-1}
            className={frame.adventureFrameCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby={MODAL_TITLE_ID}
          >
            <h2 id={MODAL_TITLE_ID} className={frame.adventureFrameCardTitle}>
              Finalizar {title}
              {plan.hasRewards
                ? ' e entregar as recompensas?'
                : ' sem recompensas?'}
            </h2>
            <dl className={handles.adventureFinishDetails}>
              <dt>Motivo</dt>
              <dd>{f.reason}</dd>
              <dt>Fechamento</dt>
              <dd>
                {f.lines.length
                  ? `${f.lines.map((l) => l.line).join(', ')}, ${rangeText(
                      Math.min(...plan.people.map((p) => p.closing)),
                      Math.max(...plan.people.map((p) => p.closing))
                    )} XP para cada um`
                  : 'sem XP de fechamento'}
              </dd>
              <dt>Lançamentos</dt>
              <dd>
                {f.openLedger.length
                  ? `${f.openLedger.length} em aberto, consolidados agora na rodada ${adventure.round + 1} (ficam travados)`
                  : 'nenhum em aberto'}
              </dd>
              {(missionGil > 0 || adjustedGil.length > 0) && (
                <>
                  <dt>Gil da missão</dt>
                  <dd>
                    {missionGil > 0
                      ? `${formatXp(missionGil)} para cada um`
                      : 'nenhum para o grupo'}
                    {adjustedGil.length > 0 && `; ${adjustedGil.join(', ')}`}
                  </dd>
                </>
              )}
              <dt>Depois</dt>
              <dd>
                O grupo não muda mais e as fichas ficam livres para outras
                aventuras.
              </dd>
            </dl>
            {plan.hasRewards ? (
              <OutcomeTable
                rows={rows}
                labels={{ xp: 'XP', loot: 'Itens', gil: 'Gil' }}
              />
            ) : (
              <p className={frame.adventureFrameNote}>
                Ninguém recebe XP, item nem gil, e não há lançamentos em aberto.
                O grupo fecha assim mesmo.
              </p>
            )}
            {f.error && (
              <p className={frame.adventureFrameError} role="alert">
                {f.error}
              </p>
            )}
            <div className={frame.adventureFrameActions}>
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
                  <LoadingIcon className={frame.adventureFrameSpin} />
                )}
                {sending ? 'Finalizando…' : label}
              </LevelUpButton>
            </div>
          </div>
        </div>
      </AdventureFrame>
    );
  }

  // ── The receipt ──────────────────────────────────────────

  const postHref = (entry: { forumPostId?: number }) =>
    entry.forumPostId ? forumPostUrl(forumOrigin, entry.forumPostId) : null;
  // "Editar" opens the entry in its own screen; the draft is kept meanwhile.
  const edit = (entry: {
    id: string;
    kind: 'xp' | 'item';
    forumPostId?: number;
  }) => {
    const at = entry.forumPostId ?? post;
    if (!at) return;
    window.location.assign(
      `/embed/aventura/${topicId}/dar-${entry.kind === 'xp' ? 'xp' : 'item'}?post=${at}&edit=${entry.id}`
    );
  };
  const gilAllInvalid = !!plan.gilAllError;

  return (
    <AdventureFrame title="Finalizar aventura" sub={headSub}>
      <div className={frame.adventureFrameBody}>
        <div className={frame.adventureFrameMain}>
          {f.sealMismatch && (
            <div
              className={`${handles.adventureFinishBanner} ${applyModifiers(handles.adventureFinishBanner, 'warn')}`}
              role="alert"
            >
              <AlertIcon />
              <div>
                <b>
                  Os lançamentos mudaram desde que você abriu o recibo. Nada foi
                  entregue.
                </b>{' '}
                O recibo já foi refeito com a lista atual; revise e confirme de
                novo. O que você preencheu continua aqui.
                <div className={frame.adventureFrameActions}>
                  <LevelUpButton variant="primary" onClick={f.dismissSeal}>
                    Revisar o recibo
                  </LevelUpButton>
                </div>
              </div>
            </div>
          )}
          {f.ownSheets.length > 0 && (
            <div className={handles.adventureFinishBanner} role="alert">
              <AlertIcon />
              <div>
                <b>
                  Você é dono{' '}
                  {f.ownSheets.length === 1 ? 'da ficha' : 'das fichas'} de{' '}
                  {f.ownSheets.join(', ')} neste grupo.
                </b>{' '}
                O dono de uma ficha é sempre jogador: o narrador não entrega
                para a própria ficha. Peça a outro narrador ou à staff para
                finalizar, ou tire a ficha do grupo.
              </div>
            </div>
          )}
          <section>
            <h2>
              Lançamentos durante a aventura
              <small>
                {f.openLedger.length} em aberto · entram todos nesta finalização
              </small>
            </h2>
            <p className={handles.adventureFinishLead}>
              Registrados com [dar-xp] e [dar-item] ao longo do tópico. Editar
              ou apagar aqui refaz o recibo na hora; o que você confirmar no fim
              é exatamente esta lista.
            </p>
            <LedgerReview
              entries={f.openLedger}
              people={f.targets}
              canEdit
              postHref={postHref}
              onEdit={edit}
              onDelete={f.removeEntry}
            />
          </section>
          <section>
            <h2>
              XP do fechamento
              <small>vale para o grupo todo, igual para cada um</small>
            </h2>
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
              Gil da missão
              <small>para cada personagem, sem dividir</small>
            </h2>
            <div className={handles.adventureFinishGil}>
              <span
                className={`${frame.adventureFrameNum}${
                  gilAllInvalid
                    ? ` ${applyModifiers(frame.adventureFrameNum, 'bad')}`
                    : ''
                }`}
                data-unit="gil"
              >
                <input
                  className={frame.adventureFrameNumInput}
                  inputMode="numeric"
                  aria-label="Gil da missão para cada personagem"
                  aria-invalid={gilAllInvalid}
                  placeholder="0"
                  value={f.gilAll}
                  onChange={(e) => f.setGilAll(e.target.value)}
                />
              </span>
              <p className={frame.adventureFrameNote}>
                Somado ao gil dos lançamentos. Para mudar o de um personagem,
                use “Ajustar gil” em Quem recebe. Até 1.000.000 por personagem,
                contando os lançamentos.
              </p>
              {plan.gilAllError && (
                <span className={frame.adventureFrameFieldError} role="alert">
                  <AlertIcon />
                  {plan.gilAllError}
                </span>
              )}
            </div>
          </section>
          <section>
            <h2>
              Quem recebe
              <small>
                {people(f.targets.length)} · XP = fechamento + lançamentos +
                bônus
              </small>
            </h2>
            <AdventureWatcherNote watchers={adventure.watchers} />
            <div className={handles.adventureFinishWho}>
              {f.targets.map((t, i) => {
                const p = adventure.participants[i];
                return (
                  <TargetRow
                    key={t.id}
                    target={t}
                    person={plan.people[i]}
                    image={p.player.image}
                    className={p.player.class}
                    ownerUsername={p.player.ownerUsername}
                    bonus={f.bonus[t.id]}
                    gilAdjust={f.gilAdjust[t.id]}
                    disabled={false}
                    onBonusOpen={() => f.setBonus(t.id, {})}
                    onBonusChange={(next) => f.setBonus(t.id, next)}
                    onBonusClear={() => f.clearBonus(t.id)}
                    onGilStart={() =>
                      f.setGilAdjust(t.id, String(plan.people[i].missionGil))
                    }
                    onGilChange={(text) => f.setGilAdjust(t.id, text)}
                    onGilReset={() => f.clearGilAdjust(t.id)}
                  />
                );
              })}
            </div>
          </section>
        </div>
        <Receipt
          plan={plan}
          lines={f.lines}
          targets={f.targets}
          openEntries={f.openLedger.length}
          reason={f.reason}
          levelUps={f.levelUps}
          blocked={f.ownSheets.length > 0}
          onRemoveLine={f.removeLine}
          onCancel={f.closeModal}
          onReview={f.review}
        />
      </div>
    </AdventureFrame>
  );
};

export default AdventureFinish;
