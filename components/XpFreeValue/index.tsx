'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '../LevelUpButton';
import XpFreeValueHandles from './handles';
import '@/styles/components/xpReceipt.scss';

interface IProps {
  /** The sheet accepts a negative value (a correction); a group does not. */
  allowNegative?: boolean;
  onAdd: (value: number) => void;
}

/** "Valor livre": an integer typed by hand, added to the receipt. */
const XpFreeValue = ({ allowNegative = true, onAdd }: IProps) => {
  const handles = useCssHandles(XpFreeValueHandles);
  const [free, setFree] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const v = parseInt(free, 10);
    if (!v) return;
    if (v < 0 && !allowNegative) {
      setError('Só inteiros, sem sinal. Correção vai pela ficha.');
      return;
    }
    setError('');
    onAdd(v);
    setFree('');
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
      {error && (
        <p className={handles.xpFreeError} role="alert">
          {error}
        </p>
      )}
    </>
  );
};

export default XpFreeValue;
