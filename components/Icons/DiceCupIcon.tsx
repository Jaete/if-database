import type { SVGProps } from 'react';
import { DicePips } from './DiceFaceIcon';

// x, y, rotation, face of each die, in the 150x170 box of the cup.
const PEEK = [
  [47.5, 21.5, -14, 1],
  [99.5, 19.5, 12, 5],
  [73.5, 32.5, 30, 3],
  [113.5, 31.5, -20, 2],
  [34.5, 33.5, 8, 6],
  [75.5, 10.5, -6, 4],
];

interface IProps extends SVGProps<SVGSVGElement> {
  /** Dice inside. */
  count: number;
}

/** The dice seen through the mouth of the painted cup. */
const DiceCupIcon = ({ count, ...props }: IProps) => (
  <svg viewBox="18 -8 112 57" aria-hidden="true" {...props}>
    {PEEK.slice(0, count).map(([x, y, r, value]) => (
      <g
        key={value}
        data-part="peek"
        transform={`translate(${x} ${y}) rotate(${r}) scale(.31) translate(-50 -50)`}
      >
        <rect width="100" height="100" rx="16" fill="#8f7143" />
        <rect x="5" y="4" width="90" height="88" rx="14" fill="#f8ecce" />
        <DicePips value={value} />
      </g>
    ))}
  </svg>
);

export default DiceCupIcon;
