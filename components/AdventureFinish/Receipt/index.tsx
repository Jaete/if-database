'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { lineValue, rangeText } from '@/lib/adventureFinish';
import type { IReceiptLine, IReceiptTarget } from '@/lib/adventureFinish';
import type { IFinishPlan } from '@/lib/adventureFinishPlan';
import { formatXp } from '@/lib/xp';
import LevelUpButton from '../../LevelUpButton';
import XpLines from '../../XpLines';
import AdventureFrameHandles from '../../AdventureFrame/handles';
import AdventureFinishHandles from '../handles';
import ReceiptHandles from './handles';

interface IProps {
  plan: IFinishPlan;
  lines: IReceiptLine[];
  targets: IReceiptTarget[];
  openEntries: number;
  reason: string;
  levelUps: number;
  /** Something blocks the finish (own sheet in the group). */
  blocked: boolean;
  onRemoveLine: (index: number) => void;
  onCancel: () => void;
  onReview: () => void;
}

/** The side receipt of the finish: lines, totals, reason and the buttons. */
const Receipt = ({
  plan,
  lines,
  targets,
  openEntries,
  reason,
  levelUps,
  blocked,
  onRemoveLine,
  onCancel,
  onReview,
}: IProps) => {
  const handles = useCssHandles(AdventureFinishHandles);
  const frame = useCssHandles(AdventureFrameHandles);
  const own = useCssHandles(ReceiptHandles);
  const { totals } = plan;
  const label = plan.hasRewards
    ? 'Finalizar e entregar'
    : 'Finalizar sem recompensas';
  const receivers = plan.people.filter(
    (p) => p.xpTotal > 0 || p.gilTotal > 0 || p.items.length > 0
  ).length;
  const range = (min: number, max: number) => rangeText(min, max);
  const missionGil = plan.people.reduce((n, p) => n + p.missionGil, 0);
  const ledgerGil = plan.people.reduce((n, p) => n + p.ledgerGil, 0);

  return (
    <aside className={frame.adventureFrameReceipt} aria-label="Recibo">
      <div className={frame.adventureFrameReceiptIn}>
        <h3>Recibo do grupo</h3>
        <XpLines
          items={lines.map((l) => {
            const vals = targets.map((t) => lineValue(l, t.level));
            return {
              label: l.line,
              amount: range(Math.min(...vals), Math.max(...vals)),
              note: l.creature
                ? 'varia com o nível de cada um'
                : 'fechamento, para cada um',
            };
          })}
          emptyText="Nenhuma fonte ainda. Sem fontes, o fechamento dá 0 XP."
          onRemove={onRemoveLine}
        />
        <dl className={own.adventureFinishKv}>
          <dt>Lançamentos em aberto</dt>
          <dd>{openEntries}</dd>
          <dt>XP dos lançamentos</dt>
          <dd>{formatXp(totals.ledgerXp)}</dd>
          <dt>Bônus individuais</dt>
          <dd>
            {totals.bonusCount
              ? `${totals.bonusCount} · +${formatXp(totals.bonusXp)}`
              : '—'}
          </dd>
        </dl>
        <div className={frame.adventureFrameTotal}>
          <span>XP por personagem</span>
          <div>
            <b>{range(plan.range.min, plan.range.max)}</b>
            <small>{formatXp(totals.xp)} XP no grupo</small>
          </div>
        </div>
        <div className={frame.adventureFrameTotal}>
          <span>Gil</span>
          <div>
            <b>{formatXp(totals.gil)}</b>
            <small>
              {formatXp(missionGil)} da missão
              {totals.gilAdjusted > 0 &&
                ` (${totals.gilAdjusted} ajustado)`} + {formatXp(ledgerGil)} dos
              lançamentos
            </small>
          </div>
        </div>
        <div className={frame.adventureFrameTotal}>
          <span>Itens</span>
          <div>
            <b>{formatXp(totals.items)}</b>
            <small>
              {totals.itemKinds} {totals.itemKinds === 1 ? 'tipo' : 'tipos'}, de{' '}
              {totals.itemEntries}{' '}
              {totals.itemEntries === 1 ? 'lançamento' : 'lançamentos'}
            </small>
          </div>
        </div>
        <div className={handles.adventureFinishReasonBox}>
          <span>Motivo · aparece no diário de cada ficha</span>
          <p>{reason}</p>
        </div>
        <div className={frame.adventureFrameSummary}>
          <span>
            <b>{receivers}</b> de {targets.length} recebem
          </span>
          {levelUps > 0 && (
            <span className={applyModifiers(frame.adventureFrameSummary, 'up')}>
              {levelUps} {levelUps === 1 ? 'sobe' : 'sobem'} de nível
            </span>
          )}
          {(totals.bonusCount > 0 || totals.gilAdjusted > 0) && (
            <span>
              {[
                totals.bonusCount ? `${totals.bonusCount} bônus` : '',
                totals.gilAdjusted ? `${totals.gilAdjusted} gil ajustado` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </div>
      </div>
      <div className={frame.adventureFrameFoot}>
        <div className={frame.adventureFrameFootBtns}>
          <LevelUpButton size="lg" onClick={onCancel}>
            Cancelar
          </LevelUpButton>
          <LevelUpButton
            variant="primary"
            size="lg"
            disabled={plan.invalid || blocked}
            onClick={onReview}
          >
            {label}
          </LevelUpButton>
        </div>
        <small
          className={`${frame.adventureFrameFootHint}${
            plan.invalid || blocked
              ? ` ${applyModifiers(frame.adventureFrameFootHint, 'error')}`
              : ''
          }`}
        >
          {blocked
            ? 'Resolva o aviso acima para finalizar.'
            : plan.invalid
              ? 'Corrija os valores marcados.'
              : plan.hasRewards
                ? 'Você confirma na próxima tela. Sem XP, item nem gil, o botão vira “Finalizar sem recompensas”.'
                : 'Ninguém recebe nada. Você confirma na próxima tela.'}
        </small>
      </div>
    </aside>
  );
};

export default Receipt;
