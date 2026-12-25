'use client';

import Image from 'next/image';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { selection } from '@/lib/diceGame/engine';
import { theFoe } from '@/lib/diceGame/opponents';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceHandles from './handles';

interface IProps {
  snapshot: ISnapshot;
}

const HOLES = 20;
const HOLE_STEP = 16.6;
const BASE = 418;
const COLUMN = { you: 78, opp: 224 };
const holeTop = (i: number) => BASE - i * HOLE_STEP;

const Race = ({ snapshot }: IProps) => {
  const handles = useCssHandles(RaceHandles);
  const { match, gain, foe } = snapshot;
  const step = match.goal / HOLES;
  const current = selection(match);
  const atRisk = match.turn + (current.bad.length ? 0 : current.points);
  const holeAt = (points: number) => Math.min(HOLES, Math.floor(points / step));

  return (
    <section
      className={handles.diceRace}
      aria-label={`Placar: você ${formatPoints(match.score.you)}, ${theFoe(foe)} ${formatPoints(match.score.opp)}, meta ${formatPoints(match.goal)}`}
    >
      <Image
        src="/taverna/mesa/placar.webp"
        alt=""
        width={1000}
        height={1533}
        unoptimized
        loading="eager"
        draggable={false}
        className={handles.diceRaceBoard}
      />
      <div className={handles.diceRaceGoal}>
        Meta {formatPoints(match.goal)}
      </div>
      {[5, 10, 15].map((i) => (
        <div
          key={i}
          className={handles.diceRaceTick}
          style={{ top: holeTop(i) }}
        >
          {formatPoints(step * i)}
        </div>
      ))}
      {(['you', 'opp'] as const).map((side) => {
        const score = match.score[side];
        const on = match.active === side && match.phase !== 'over';
        const from = holeAt(score);
        const to =
          match.active === side && match.phase !== 'bust'
            ? holeAt(score + atRisk)
            : from;
        return (
          <div key={side}>
            {Array.from({ length: HOLES + 1 }, (_, i) => (
              <div
                key={i}
                className={[
                  handles.diceRaceHole,
                  i % 5 ? '' : applyModifiers(handles.diceRaceHole, 'big'),
                  i > from && i <= to
                    ? applyModifiers(handles.diceRaceHole, 'may')
                    : '',
                ].join(' ')}
                style={{ left: COLUMN[side], top: holeTop(i) }}
              />
            ))}
            <div
              className={`${handles.diceRacePeg} ${applyModifiers(handles.diceRacePeg, side)}`}
              style={{
                transform: `translate(${COLUMN[side]}px,${holeTop(from)}px)`,
              }}
            />
            <div
              className={`${handles.diceRaceWho} ${applyModifiers(handles.diceRaceWho, side)}${on ? ` ${applyModifiers(handles.diceRaceWho, 'on')}` : ''}`}
            >
              <span className={handles.diceRaceName}>
                {side === 'you' ? 'Você' : foe.name}
              </span>
              <b className={handles.diceRaceScore}>{formatPoints(score)}</b>
            </div>
          </div>
        );
      })}
      {gain && (
        <div
          key={gain.id}
          className={handles.diceRaceGain}
          style={{ left: COLUMN[gain.side] }}
        >
          +{formatPoints(gain.points)}
        </div>
      )}
    </section>
  );
};

export default Race;
