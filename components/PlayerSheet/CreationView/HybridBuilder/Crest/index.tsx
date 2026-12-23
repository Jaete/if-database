'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import type { IHybridOrigin } from '@/lib/hybrid/rules';
import HybridBuilderHandles from '../handles';

interface IProps {
  origins: IHybridOrigin[];
  slots: (string | null)[];
}

/** Two interlocked diamonds; the strong blood is the filled one, in front. */
const Crest = ({ origins, slots }: IProps) => {
  const handles = useCssHandles(HybridBuilderHandles);
  const found = slots.map((slug) => origins.find((o) => o.race.slug === slug));

  const diamond = (index: number) => {
    const origin = found[index];
    const cx = index === 0 ? 31 : 61;
    const strong = origin?.dominant;
    const state = strong ? 'strong' : origin ? 'plain' : 'empty';
    return (
      <g key={index}>
        <path
          className={`${handles.crMixCrestShape} ${applyModifiers(handles.crMixCrestShape, state)}`}
          d={`M${cx} 4 L${cx + 26} 30 L${cx} 56 L${cx - 26} 30Z`}
        />
        <text
          className={`${handles.crMixCrestLetter} ${applyModifiers(handles.crMixCrestLetter, state)}`}
          x={strong ? cx : cx + (index === 0 ? -7 : 7)}
          y={37}
          textAnchor="middle"
        >
          {origin?.race.name.charAt(0) ?? ''}
        </text>
      </g>
    );
  };
  // Painted last means in front.
  const layers = found[0]?.dominant ? [1, 0] : [0, 1];

  return (
    <svg className={handles.crMixCrest} viewBox="0 0 92 60" aria-hidden="true">
      {layers.map(diamond)}
    </svg>
  );
};

export default Crest;
