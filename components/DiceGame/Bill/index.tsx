'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { capitalize, theFoe } from '@/lib/diceGame/opponents';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceSealIcon } from '../../Icons';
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
  const { bill, match, foe } = snapshot;
  const theOpponent = capitalize(theFoe(foe));
  const won = match.winner === 'you';

  useEffect(() => {
    if (bill) sealRef.current?.focus({ preventScroll: true });
  }, [bill]);

  const lines = [
    ['Você', formatPoints(match.score.you)],
    [theOpponent, formatPoints(match.score.opp)],
    ['Meta', formatPoints(match.goal)],
    ['Seus turnos', match.history.filter((h) => h.side === 'you').length],
    ['Seu melhor turno', formatPoints(match.best)],
    ['Vezes que você estourou', match.busts],
  ];

  return (
    <>
      <Image
        src="/taverna/mesa/bolsa.webp"
        alt=""
        width={342}
        height={480}
        unoptimized
        loading="eager"
        draggable={false}
        className={`${handles.dicePurse}${bill && won ? ` ${applyModifiers(handles.dicePurse, 'on')}` : ''}`}
      />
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
                ? `${theOpponent} empurra a bolsa para o seu lado.`
                : `${theOpponent} recolhe os dados sem dizer nada.`}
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
              Trocar meta ou rival
            </button>
          </>
        )}
      </section>
    </>
  );
};

export default Bill;
