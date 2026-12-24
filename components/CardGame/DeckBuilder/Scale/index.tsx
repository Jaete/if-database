'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  BALANCE_LABELS,
  balanceOf,
  manaBalance,
  type IDeckTally,
} from '@/lib/cardGame/deck/stats';
import ScaleHandles from './handles';

/** Arm of the beam, in drawing units. */
const ARM = 103;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const Pan = ({ right }: { right?: boolean }) => {
  const x = right ? 212 : 38;
  return (
    <>
      <path
        d={`M${x} 42L${x - 38} 142M${x} 42L${x + 38} 142`}
        stroke="var(--deck-brass)"
        strokeWidth="1.5"
        fill="none"
      />
      <path d={`M${x - 40} 142h80q-6 18-40 18t-40-18z`} fill="#c4965a" />
      <path d={`M${x} 160q34 0 40-18h-16q-6 14-24 18z`} fill="#7d5730" />
    </>
  );
};

/** Brass scale: veios on the left, the other cards on the right. */
const Scale = ({ tally }: { tally: IDeckTally }) => {
  const handles = useCssHandles(ScaleHandles);
  const angle = Math.max(-13, Math.min(13, -manaBalance(tally).excess * 1.45));
  const drop = Math.sin((angle * Math.PI) / 180) * ARM;
  const gems = Math.min(tally.mana, 21);
  const cards = Math.min(tally.creatures + tally.spells, 42);

  // Gems pile in a pyramid six wide.
  const heap = Array.from({ length: gems }, (_, index) => {
    let row = 0;
    let slot = index;
    while (slot >= 6 - row && 6 - row > 1) {
      slot -= 6 - row;
      row++;
    }
    return [slot - (6 - row - 1) / 2, row];
  });

  return (
    <div className={handles.deckBuilderScale}>
      <svg
        className={handles.deckBuilderScaleArt}
        viewBox="0 0 250 206"
        width="250"
        height="206"
        aria-hidden="true"
      >
        <path d="M78 200h94l-14-14h-66z" fill="#7d5730" />
        <path d="M78 200h94v5H78z" fill="#4a3120" />
        <path d="M119 40h12l4 148h-20z" fill="#c4965a" />
        <path d="M126 40h5l4 148h-8z" fill="#7d5730" />
        <path
          d="M95 72a42 42 0 0 0 60 0"
          fill="none"
          stroke="#6e4c28"
          strokeWidth="9"
        />
        <path
          d="M112 80.5a42 42 0 0 0 26 0"
          fill="none"
          stroke="#fbe3b4"
          strokeWidth="9"
        />
        <g
          className={handles.deckBuilderScaleBeam}
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <path d="M22 40l103-7 103 7v5l-103 5-103-5z" fill="#e4bd83" />
          <path d="M125 50l103-5v-3l-103 2z" fill="#7d5730" />
          <path d="M122 46l3 42 3-42z" fill="#8c2f22" />
          <circle cx="125" cy="42" r="10" fill="#c4965a" />
          <circle cx="122" cy="39" r="4" fill="#fbe3b4" />
        </g>
        <g
          className={handles.deckBuilderScalePan}
          style={{ transform: `translateY(${-drop}px)` }}
        >
          <Pan />
          {heap.map(([x, row], index) => (
            <path
              key={index}
              d="M17 1l15 10v18L17 39 2 29V11z"
              transform={`translate(${38 + x * 11.5 - 7} ${125 - row * 11}) scale(.42)`}
              fill="#4c9dac"
              stroke="#d2f4f4"
              strokeWidth="2"
            />
          ))}
        </g>
        <g
          className={handles.deckBuilderScalePan}
          style={{ transform: `translateY(${drop}px)` }}
        >
          <Pan right />
          {Array.from({ length: cards }, (_, index) => {
            let fill = index % 2 ? '#f8efde' : '#d9c7a0';
            if (index < tally.spells) fill = '#7fa3ad';
            return (
              <rect
                key={index}
                x={212 - 22 + ((index * 5) % 4)}
                y={142 - 2.7 - index * 2.5}
                width="42"
                height="2.6"
                rx=".8"
                fill={fill}
                stroke="#4a3120"
                strokeWidth=".35"
              />
            );
          })}
        </g>
      </svg>
      <p className={handles.deckBuilderScaleWord}>
        {BALANCE_LABELS[balanceOf(tally)]}
      </p>
      <p className={handles.deckBuilderScaleDetail}>
        {plural(tally.mana, 'veio', 'veios')},{' '}
        {plural(tally.creatures, 'criatura', 'criaturas')},{' '}
        {plural(tally.spells, 'feitiço', 'feitiços')}
      </p>
    </div>
  );
};

export default Scale;
