'use client';

import { useEffect, useRef } from 'react';
import { TUTOR_WORDS } from '@/lib/diceGame/tutorial';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceSealIcon } from '../../../Icons';
import BillHandles from '../../Bill/handles';
import EndHandles from './handles';

interface IProps {
  shown: boolean;
  onPlay: () => void;
  onAgain: () => void;
}

/** The last sheet, on the same paper as the bill of a match. */
const End = ({ shown, onPlay, onAgain }: IProps) => {
  const bill = useCssHandles(BillHandles);
  const handles = useCssHandles(EndHandles);
  const sealRef = useRef<HTMLButtonElement>(null);
  const { title, sub, rows } = TUTOR_WORDS.end;

  useEffect(() => {
    if (shown) sealRef.current?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <section
      className={`${bill.diceBill}${shown ? ` ${applyModifiers(bill.diceBill, 'on')}` : ''}`}
      aria-live="polite"
    >
      {shown && (
        <>
          <div className={bill.diceBillSheet} />
          <h2 className={`${bill.diceBillTitle} ${handles.diceTutorDone}`}>
            {title}
          </h2>
          <p className={bill.diceBillSub}>{sub}</p>
          <dl className={bill.diceBillList}>
            {rows.map(([term, value]) => (
              <div key={term} className={bill.diceBillRow}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <button
            ref={sealRef}
            type="button"
            className={bill.diceBillSeal}
            onClick={onPlay}
          >
            <DiceSealIcon />
            Jogar
          </button>
          <button type="button" className={bill.diceBillAlt} onClick={onAgain}>
            Repetir o tutorial
          </button>
        </>
      )}
    </section>
  );
};

export default End;
