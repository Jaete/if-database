'use client';

import { useEffect, useRef } from 'react';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DicePurseIcon, DiceSealIcon } from '../../Icons';
import BillHandles from './handles';

interface IProps {
  snapshot: ISnapshot;
  onRematch: () => void;
  onChangeGoal: () => void;
}

/** The end of the match: the tavern bill, and the purse for the winner. */
const Bill = ({ snapshot, onRematch, onChangeGoal }: IProps) => {
  const handles = useCssHandles(BillHandles);
  const sealRef = useRef<HTMLButtonElement>(null);
  const { bill, match } = snapshot;
  const won = match.winner === 'you';

  useEffect(() => {
    if (bill) sealRef.current?.focus({ preventScroll: true });
  }, [bill]);

  const lines = [
    ['Você', formatPoints(match.score.you)],
    ['O Encapuzado', formatPoints(match.score.opp)],
    ['Meta', formatPoints(match.goal)],
    ['Seus turnos', match.history.filter((h) => h.side === 'you').length],
    ['Seu melhor turno', formatPoints(match.best)],
    ['Vezes que você estourou', match.busts],
  ];

  return (
    <>
      <div
        className={`${handles.dicePurse}${bill && won ? ` ${applyModifiers(handles.dicePurse, 'on')}` : ''}`}
        aria-hidden="true"
      >
        <DicePurseIcon />
      </div>
      <section
        className={`${handles.diceBill}${bill ? ` ${applyModifiers(handles.diceBill, 'on')}` : ''}`}
        aria-live="polite"
      >
        {bill && (
          <>
            <div className={handles.diceBillSheet} />
            <h2 className={handles.diceBillTitle}>
              {won ? 'Vitória' : 'Derrota'}
            </h2>
            <p className={handles.diceBillSub}>
              {won
                ? 'O Encapuzado empurra a bolsa para o seu lado.'
                : 'O Encapuzado recolhe os dados sem dizer nada.'}
            </p>
            <dl className={handles.diceBillList}>
              {lines.map(([term, value]) => (
                <div key={term} className={handles.diceBillRow}>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <button
              ref={sealRef}
              type="button"
              className={handles.diceBillSeal}
              onClick={onRematch}
            >
              <DiceSealIcon />
              Revanche
            </button>
            <button
              type="button"
              className={handles.diceBillAlt}
              onClick={onChangeGoal}
            >
              Trocar a meta
            </button>
          </>
        )}
      </section>
    </>
  );
};

export default Bill;
