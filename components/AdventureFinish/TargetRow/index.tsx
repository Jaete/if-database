'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatXp, xpProgress, xpToNext } from '@/lib/xp';
import type { IReceiptTarget } from '@/lib/adventureFinish';
import type { IBonusDraft, IPlanPerson } from '@/lib/adventureFinishPlan';
import AdventureFrameHandles from '../../AdventureFrame/handles';
import AdventurePortrait from '../../AdventurePortrait';
import { AlertIcon } from '../../Icons';
import XpSegs from '../../XpSegs';
import TargetRowHandles from './handles';

interface IProps {
  target: IReceiptTarget;
  person: IPlanPerson;
  image?: string;
  className: string;
  ownerUsername?: string;
  /** Typed free bonus; undefined while there is none. */
  bonus?: IBonusDraft;
  /** Typed mission gil of this character; undefined while following the group. */
  gilAdjust?: string;
  disabled: boolean;
  onBonusOpen: () => void;
  onBonusChange: (next: Partial<IBonusDraft>) => void;
  onBonusClear: () => void;
  onGilStart: () => void;
  onGilChange: (text: string) => void;
  onGilReset: () => void;
}

const signed = (n: number) => (n ? `+${formatXp(n)}` : '—');

/**
 * One character of the group: who, what they get (items, gil, XP from the
 * closing, the ledger and the free bonus) and the XP bar preview.
 */
const TargetRow = ({
  target,
  person,
  image,
  className,
  ownerUsername,
  bonus,
  gilAdjust,
  disabled,
  onBonusOpen,
  onBonusChange,
  onBonusClear,
  onGilStart,
  onGilChange,
  onGilReset,
}: IProps) => {
  const handles = useCssHandles(TargetRowHandles);
  const frame = useCssHandles(AdventureFrameHandles);
  const firstName = target.name.split(' ')[0];
  const id = `adventure-finish-${target.id}`;

  const before = xpProgress(target.level, target.xp);
  const gain = person.xpTotal;
  const after = xpProgress(target.level, target.xp + gain);
  const need = xpToNext(after.earned);
  const ups = after.earned - before.earned;

  const gilNote = person.gilAdjusted
    ? `${formatXp(person.ledgerGil)} dos lançamentos + ${formatXp(person.missionGil)} da missão (ajustado)`
    : person.missionGil || person.ledgerGil
      ? [
          person.ledgerGil
            ? `${formatXp(person.ledgerGil)} dos lançamentos`
            : '',
          person.missionGil ? `${formatXp(person.missionGil)} da missão` : '',
        ]
          .filter(Boolean)
          .join(' + ')
      : 'nada';

  const bad = (flag: boolean) =>
    flag ? ` ${applyModifiers(frame.adventureFrameNum, 'bad')}` : '';

  return (
    <div className={handles.adventureFinishRow}>
      <AdventurePortrait name={target.name} image={image} size="md" />
      <div className={handles.adventureFinishRowText}>
        <span className={handles.adventureFinishRowName}>{target.name}</span>
        <span className={handles.adventureFinishRowSub}>
          {className} {target.level}
          {ownerUsername && (
            <>
              {' '}
              · jogador <b>{ownerUsername}</b>
            </>
          )}
        </span>

        <div className={handles.adventureFinishSubLine}>
          <span className={handles.adventureFinishCap}>Itens</span>
          <span className={handles.adventureFinishGiven}>
            {person.items.length ? (
              person.items.map((i) => (
                <span key={i.name}>
                  <b>{i.qty}×</b> {i.name}
                </span>
              ))
            ) : (
              <span>nenhum</span>
            )}
          </span>
        </div>

        <div className={handles.adventureFinishSubLine}>
          <span className={handles.adventureFinishCap}>Gil</span>
          {gilAdjust !== undefined ? (
            <span
              className={`${frame.adventureFrameNum}${bad(!!person.gilError)}`}
              data-unit="gil"
            >
              <input
                id={`${id}-gil`}
                className={frame.adventureFrameNumInput}
                inputMode="numeric"
                aria-label={`Gil da missão de ${target.name}`}
                aria-invalid={!!person.gilError}
                aria-describedby={person.gilError ? `${id}-gil-err` : undefined}
                value={gilAdjust}
                disabled={disabled}
                onChange={(e) => onGilChange(e.target.value)}
              />
            </span>
          ) : (
            <span className={handles.adventureFinishMono}>
              {formatXp(person.gilTotal)} gil
            </span>
          )}
          <span className={handles.adventureFinishRowSub}>{gilNote}</span>
          <button
            type="button"
            className={handles.adventureFinishLink}
            disabled={disabled}
            onClick={gilAdjust !== undefined ? onGilReset : onGilStart}
          >
            {gilAdjust !== undefined ? 'Usar o valor do grupo' : 'Ajustar gil'}
          </button>
        </div>
        {person.gilError && (
          <span
            id={`${id}-gil-err`}
            className={handles.adventureFinishFieldError}
            role="alert"
          >
            <AlertIcon />
            {person.gilError}
          </span>
        )}

        {bonus ? (
          <div className={handles.adventureFinishBonus}>
            <span
              className={`${frame.adventureFrameNum}${bad(!!person.bonus.xpError)}`}
              data-unit="XP"
            >
              <input
                id={`${id}-bonus`}
                className={frame.adventureFrameNumInput}
                inputMode="numeric"
                aria-label={`Bônus de XP de ${target.name}`}
                aria-invalid={!!person.bonus.xpError}
                aria-describedby={
                  person.bonus.xpError ? `${id}-bonus-err` : undefined
                }
                value={bonus.xp}
                disabled={disabled}
                onChange={(e) => onBonusChange({ xp: e.target.value })}
              />
            </span>
            <input
              className={`${handles.adventureFinishBonusReason}${
                person.bonus.reasonError
                  ? ` ${applyModifiers(handles.adventureFinishBonusReason, 'bad')}`
                  : ''
              }`}
              aria-label={`Motivo do bônus de ${target.name} (obrigatório)`}
              aria-invalid={!!person.bonus.reasonError}
              aria-describedby={
                person.bonus.reasonError ? `${id}-reason-err` : undefined
              }
              placeholder="Motivo do bônus (obrigatório)"
              maxLength={120}
              value={bonus.reason}
              disabled={disabled}
              onChange={(e) => onBonusChange({ reason: e.target.value })}
            />
            <button
              type="button"
              className={handles.adventureFinishLink}
              disabled={disabled}
              onClick={onBonusClear}
            >
              Tirar bônus
            </button>
            {(person.bonus.xpError || person.bonus.reasonError) && (
              <span
                id={
                  person.bonus.xpError ? `${id}-bonus-err` : `${id}-reason-err`
                }
                className={handles.adventureFinishFieldError}
                role="alert"
              >
                <AlertIcon />
                {person.bonus.xpError ?? person.bonus.reasonError}
              </span>
            )}
          </div>
        ) : (
          <div>
            <button
              type="button"
              className={handles.adventureFinishLink}
              disabled={disabled}
              onClick={onBonusOpen}
            >
              + Bônus de XP só para {firstName}
            </button>
          </div>
        )}
      </div>

      <div className={handles.adventureFinishPreview} aria-live="polite">
        {person.xpError ? (
          <span className={handles.adventureFinishFieldError} role="alert">
            <AlertIcon />
            {person.xpError}
          </span>
        ) : (
          <>
            <div className={handles.adventureFinishPreviewTop}>
              <span
                className={`${handles.adventureFinishGain}${
                  gain
                    ? ''
                    : ` ${applyModifiers(handles.adventureFinishGain, 'zero')}`
                }`}
              >
                {gain ? `+${formatXp(gain)}` : '0'} XP
              </span>
              <span className={handles.adventureFinishArrow}>
                {formatXp(before.into)} → {formatXp(after.into)}
                {need !== null && ` / ${formatXp(need)}`}
              </span>
            </div>
            <dl className={handles.adventureFinishXpSum}>
              <div>
                <dt>fechamento</dt>
                <dd>{signed(person.closing)}</dd>
              </div>
              <div>
                <dt>lançamentos</dt>
                <dd>{signed(person.ledgerXp)}</dd>
              </div>
              <div>
                <dt>bônus</dt>
                <dd>{signed(person.bonus.xp)}</dd>
              </div>
            </dl>
            <div className={handles.adventureFinishBars} aria-hidden="true">
              <XpSegs level={target.level} pool={target.xp} total={gain} />
            </div>
            <span
              className={`${handles.adventureFinishUp}${
                ups
                  ? ''
                  : ` ${applyModifiers(handles.adventureFinishUp, 'none')}`
              }`}
            >
              {ups
                ? `→ sobe para o nível ${after.earned}${
                    ups > 1 ? ` (${ups} níveis)` : ''
                  }`
                : need !== null
                  ? `Faltam ${formatXp(need - after.into)} para o nível ${after.earned + 1}.`
                  : 'Nível máximo da tabela. A XP continua acumulando.'}
            </span>
          </>
        )}
      </div>
    </div>
  );
};

export default TargetRow;
