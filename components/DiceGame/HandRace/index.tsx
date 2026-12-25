'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { ISnapshot } from '@/lib/diceGame/controller';
import { selection } from '@/lib/diceGame/engine';
import { HOODED, theFoe } from '@/lib/diceGame/opponents';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PortraitPlaceholderIcon } from '../../Icons';
import { GOALS } from '../goals';
import HandRaceHandles from './handles';

interface IProps {
  snapshot: ISnapshot;
  playerImage?: string;
}

const HOLES = 20;

/** The peg board of a phone: one lane for each, a face at its start. */
const HandRace = ({ snapshot, playerImage }: IProps) => {
  const handles = useCssHandles(HandRaceHandles);
  const [failed, setFailed] = useState<string[]>([]);
  const { match, gain, foe } = snapshot;
  const step = match.goal / HOLES;
  const current = selection(match);
  const atRisk = match.turn + (current.bad.length ? 0 : current.points);
  const holeAt = (points: number) => Math.min(HOLES, Math.floor(points / step));
  const drink = GOALS.find((g) => g.goal === match.goal) ?? GOALS[1];
  const usable = (src?: string) => (src && !failed.includes(src) ? src : null);
  const fail = (src: string) => () => setFailed((list) => [...list, src]);
  const rivalArt = usable(foe.art) ?? HOODED.art!;
  const mine = usable(playerImage);

  return (
    <section
      className={handles.diceLanes}
      data-slot="lanes"
      aria-label={`Placar: você ${formatPoints(match.score.you)}, ${theFoe(foe)} ${formatPoints(match.score.opp)}, meta ${formatPoints(match.goal)}`}
    >
      {(['opp', 'you'] as const).map((side) => {
        const score = match.score[side];
        const on = match.active === side && match.phase !== 'over';
        const from = holeAt(score);
        const to =
          match.active === side && match.phase !== 'bust'
            ? holeAt(score + atRisk)
            : from;
        return (
          <div
            key={side}
            className={`${handles.diceLane} ${applyModifiers(handles.diceLane, side)}${on ? ` ${applyModifiers(handles.diceLane, 'on')}` : ''}`}
          >
            <span className={handles.diceLaneFace}>
              {side === 'opp' ? (
                <Image
                  src={rivalArt}
                  alt=""
                  width={1008}
                  height={1536}
                  unoptimized
                  loading="eager"
                  className={handles.diceLaneFaceRival}
                  onError={fail(rivalArt)}
                />
              ) : mine ? (
                <Image
                  src={mine}
                  alt=""
                  fill
                  unoptimized
                  loading="eager"
                  className={handles.diceLaneFaceMine}
                  onError={fail(mine)}
                />
              ) : (
                <PortraitPlaceholderIcon />
              )}
            </span>
            <span className={handles.diceLaneWho}>
              <span className={handles.diceLaneName}>
                {side === 'you' ? 'Você' : foe.name}
              </span>
              <b className={handles.diceLaneScore}>{formatPoints(score)}</b>
              {gain?.side === side && (
                <i key={gain.id} className={handles.diceLaneGain}>
                  +{formatPoints(gain.points)}
                </i>
              )}
            </span>
            <span className={handles.diceLaneHoles} aria-hidden="true">
              {Array.from({ length: HOLES + 1 }, (_, i) => (
                <i
                  key={i}
                  className={[
                    i % 5 ? '' : applyModifiers(handles.diceLaneHoles, 'big'),
                    i > from && i <= to
                      ? applyModifiers(handles.diceLaneHoles, 'may')
                      : '',
                  ].join(' ')}
                />
              ))}
              <i
                className={handles.diceLanePeg}
                style={{ left: `${(from / HOLES) * 100}%` }}
              />
            </span>
          </div>
        );
      })}
      <div className={handles.diceLaneGoal}>
        <Image
          src={drink.art.src}
          alt=""
          width={drink.art.width}
          height={drink.art.height}
          unoptimized
          loading="eager"
        />
        <span>Meta</span>
        <b>{formatPoints(match.goal)}</b>
      </div>
    </section>
  );
};

export default HandRace;
