'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatXp, xpProgress, xpToNext } from '@/lib/xp';
import type { IReceiptTarget, XpValue } from '@/lib/adventureFinish';
import AdventurePortrait from '../../AdventurePortrait';
import { AlertIcon } from '../../Icons';
import XpSegs from '../../XpSegs';
import TargetRowHandles from './handles';

interface IProps {
  target: IReceiptTarget;
  image?: string;
  className: string;
  ownerUsername?: string;
  value: XpValue;
  /** What the receipt gives this character (shown as the input hint). */
  receiptValue: number;
  /** The typed adjustment, or undefined when following the receipt. */
  adjustment?: string;
  disabled: boolean;
  onAdjustStart: () => void;
  onAdjustChange: (text: string) => void;
  onAdjustReset: () => void;
}

/** One character of the group: who, the XP they get and the bar preview. */
const TargetRow = ({
  target,
  image,
  className,
  ownerUsername,
  value,
  receiptValue,
  adjustment,
  disabled,
  onAdjustStart,
  onAdjustChange,
  onAdjustReset,
}: IProps) => {
  const handles = useCssHandles(TargetRowHandles);
  const adjusting = adjustment !== undefined;
  const firstName = target.name.split(' ')[0];
  const inputId = `adventure-finish-xp-${target.id}`;

  const before = xpProgress(target.level, target.xp);
  const gain = 'n' in value ? value.n : 0;
  const after = xpProgress(target.level, target.xp + gain);
  const need = xpToNext(after.earned);
  const ups = after.earned - before.earned;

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
        <div className={handles.adventureFinishAdjust}>
          {adjusting ? (
            <>
              <span
                className={`${handles.adventureFinishNum}${
                  'err' in value
                    ? ` ${applyModifiers(handles.adventureFinishNum, 'bad')}`
                    : ''
                }`}
              >
                <input
                  id={inputId}
                  className={handles.adventureFinishNumInput}
                  inputMode="numeric"
                  aria-label={`XP de ${target.name}`}
                  aria-invalid={'err' in value}
                  aria-describedby={
                    'err' in value ? `${inputId}-err` : undefined
                  }
                  placeholder={formatXp(receiptValue)}
                  value={adjustment}
                  disabled={disabled}
                  onChange={(e) => onAdjustChange(e.target.value)}
                />
              </span>
              <button
                type="button"
                className={handles.adventureFinishLink}
                disabled={disabled}
                onClick={() => onAdjustChange('0')}
              >
                Zerar
              </button>
              <button
                type="button"
                className={handles.adventureFinishLink}
                disabled={disabled}
                onClick={onAdjustReset}
              >
                Usar o recibo
              </button>
            </>
          ) : (
            <button
              type="button"
              className={handles.adventureFinishLink}
              disabled={disabled}
              onClick={onAdjustStart}
            >
              Ajustar só para {firstName}
            </button>
          )}
        </div>
      </div>
      <div className={handles.adventureFinishPreview} aria-live="polite">
        {'err' in value ? (
          <span
            id={`${inputId}-err`}
            className={handles.adventureFinishFieldError}
            role="alert"
          >
            <AlertIcon />
            {value.err}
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
