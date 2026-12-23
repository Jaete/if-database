'use client';

import { useId, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceCrestHandles from './handles';
import '@/styles/components/raceCrest.scss';

interface IProps {
  /** Left and right origins; a missing one is drawn as an empty diamond. */
  marks: (
    | {
        name: string;
        /** The race's icon; without it, or if it fails, the initial is shown. */
        crest?: string;
        dominant?: boolean;
      }
    | null
    | undefined
  )[];
}

/** Half diagonals: the strong blood is a little larger than the other. */
const RADIUS = { strong: 29, plain: 24, even: 26 } as const;
/** Width of the gold or plain rim left around the icon. */
const RIM = { strong: 4, plain: 1.25 } as const;
/** Distance between the two centres. */
const SPREAD = 36;

const diamondPath = (cx: number, r: number) =>
  `M${cx} ${30 - r} L${cx + r} 30 L${cx} ${30 + r} L${cx - r} 30Z`;

/**
 * Two interlocked diamonds with each origin's icon (or initial); the strong
 * blood is larger, has the filled rim and sits in front.
 */
const RaceCrest = ({ marks }: IProps) => {
  const handles = useCssHandles(RaceCrestHandles);
  const clipId = `crest-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [broken, setBroken] = useState<string[]>([]);

  const anyStrong = !!(marks[0]?.dominant || marks[1]?.dominant);
  const radius = [0, 1].map((i) => {
    if (!anyStrong) return RADIUS.even;
    return marks[i]?.dominant ? RADIUS.strong : RADIUS.plain;
  });
  // Centres the pair in the viewBox whichever side is the larger one.
  const left = 50 - (SPREAD + radius[1] - radius[0]) / 2;
  const centers = [left, left + SPREAD];

  const diamond = (index: number) => {
    const mark = marks[index];
    const cx = centers[index];
    const strong = mark?.dominant;
    const state = strong ? 'strong' : mark ? 'plain' : 'empty';
    const url = mark?.crest;
    const icon = url && !broken.includes(url) ? url : null;
    const inner = radius[index] - (strong ? RIM.strong : RIM.plain);
    return (
      <g key={index}>
        <path
          className={`${handles.raceCrestShape} ${applyModifiers(handles.raceCrestShape, state)}`}
          d={diamondPath(cx, radius[index])}
        />
        {icon ? (
          <>
            <clipPath id={`${clipId}-${index}`}>
              <path d={diamondPath(cx, inner)} />
            </clipPath>
            <image
              key={icon}
              href={icon}
              x={cx - inner}
              y={30 - inner}
              width={inner * 2}
              height={inner * 2}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId}-${index})`}
              onError={() => setBroken((prev) => [...prev, icon])}
            />
          </>
        ) : (
          <text
            className={`${handles.raceCrestLetter} ${applyModifiers(handles.raceCrestLetter, state)}`}
            x={strong ? cx : cx + (index === 0 ? -4 : 4)}
            y={37}
            textAnchor="middle"
          >
            {mark?.name.charAt(0) ?? ''}
          </text>
        )}
      </g>
    );
  };
  // Painted last means in front.
  const layers = marks[0]?.dominant ? [1, 0] : [0, 1];

  return (
    <svg className={handles.raceCrest} viewBox="0 0 100 60" aria-hidden="true">
      {layers.map(diamond)}
    </svg>
  );
};

export default RaceCrest;
