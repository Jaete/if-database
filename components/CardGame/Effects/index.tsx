'use client';

import type { CSSProperties } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { BlotIcon } from '../../Icons';
import type { TPoint } from '../layout';
import EffectsHandles from './handles';

export type ITableEffect = { id: number } & (
  | { kind: 'damage' | 'heal'; at: TPoint; amount: number }
  | { kind: 'bolt'; from: TPoint; to: TPoint; good: boolean }
);

interface IProps {
  effects: ITableEffect[];
}

/** Wax blots with the numbers, and the light of a spell crossing the table. */
const Effects = ({ effects }: IProps) => {
  const handles = useCssHandles(EffectsHandles);

  return (
    <>
      {effects.map((effect) => {
        if (effect.kind === 'bolt') {
          return (
            <span
              key={effect.id}
              className={`${handles.cardGameBolt}${
                effect.good
                  ? ` ${applyModifiers(handles.cardGameBolt, 'good')}`
                  : ''
              }`}
              style={
                {
                  '--bolt-x0': `${effect.from[0]}px`,
                  '--bolt-y0': `${effect.from[1]}px`,
                  '--bolt-x1': `${effect.to[0]}px`,
                  '--bolt-y1': `${effect.to[1]}px`,
                } as CSSProperties
              }
              aria-hidden="true"
            />
          );
        }
        const heal = effect.kind === 'heal';
        return (
          <span
            key={effect.id}
            className={`${handles.cardGameSplat}${
              heal ? ` ${applyModifiers(handles.cardGameSplat, 'heal')}` : ''
            }`}
            style={{ left: effect.at[0], top: effect.at[1] }}
            aria-hidden="true"
          >
            <BlotIcon className={handles.cardGameSplatBlot} />
            {heal ? '+' : '−'}
            {effect.amount}
          </span>
        );
      })}
    </>
  );
};

export default Effects;
