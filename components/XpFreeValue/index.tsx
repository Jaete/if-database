'use client';

import { useId, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { REASON_MAX } from '@/lib/adventureLedger';
import LevelUpButton from '../LevelUpButton';
import XpFreeValueHandles from './handles';
import '@/styles/components/xpReceipt.scss';

interface IProps {
  /** The sheet accepts a negative value (a correction); a group does not. */
  allowNegative?: boolean;
  onAdd: (value: number, reason: string) => void;
}

/**
 * "Valor livre": an integer typed by hand, added to the receipt. It always
 * carries a written reason (1 to REASON_MAX characters), like the individual
 * bonus of an adventure finish.
 */
const XpFreeValue = ({ allowNegative = true, onAdd }: IProps) => {
  const handles = useCssHandles(XpFreeValueHandles);
  const [free, setFree] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const reasonId = useId();
  const value = parseInt(free, 10);
  const showReason = !!value;
  const reasonMissing = !reason.trim();

  const submit = () => {
    const v = parseInt(free, 10);
    if (!v) return;
    if (v < 0 && !allowNegative) {
      setError('Só inteiros, sem sinal. Correção vai pela ficha.');
      return;
    }
    if (reasonMissing) {
      setError('Informe o motivo do valor livre.');
      return;
    }
    setError('');
    onAdd(v, reason.trim());
    setFree('');
    setReason('');
  };

  return (
    <>
      <label className={handles.xpFreeLabel}>
        <span>Valor livre</span>
        <span className={handles.luGrantFree}>
          <input
            className={handles.xpFreeField}
            type="number"
            inputMode="numeric"
            placeholder="0"
            min={allowNegative ? undefined : 0}
            value={free}
            onChange={(e) => {
              setFree(e.target.value);
              setError('');
            }}
          />
          <LevelUpButton onClick={submit}>Somar</LevelUpButton>
        </span>
      </label>
      {showReason && (
        <div className={handles.xpFreeReason}>
          <div className={handles.xpFreeReasonTop}>
            <label htmlFor={reasonId}>
              Motivo do valor livre · obrigatório
            </label>
            <em>
              {reason.length}/{REASON_MAX}
            </em>
          </div>
          <input
            id={reasonId}
            className={`${handles.xpFreeField}${
              error && reasonMissing ? ` ${handles.xpFreeField}--bad` : ''
            }`}
            type="text"
            maxLength={REASON_MAX}
            aria-invalid={!!error && reasonMissing}
            placeholder="Ex.: Bônus por interpretação"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError('');
            }}
          />
        </div>
      )}
      {error && (
        <p className={handles.xpFreeError} role="alert">
          {error}
        </p>
      )}
    </>
  );
};

export default XpFreeValue;
