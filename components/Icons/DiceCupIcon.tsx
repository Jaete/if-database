import type { SVGProps } from 'react';
import { DicePips } from './DiceFaceIcon';

// x, y, rotation, face of the dice peeking out of the cup.
const PEEK = [
  [52, 30, -14, 1],
  [84, 27, 12, 5],
  [68, 37, 30, 3],
  [100, 34, -20, 2],
  [36, 33, 8, 6],
  [76, 22, -6, 4],
];

interface IProps extends SVGProps<SVGSVGElement> {
  /** Dice inside. */
  count: number;
}

/** Leather dice cup. */
const DiceCupIcon = ({ count, ...props }: IProps) => (
  <svg viewBox="0 0 150 170" aria-hidden="true" {...props}>
    <ellipse cx="75" cy="30" rx="56" ry="18" fill="#1c0f0a" />
    <path
      d="M19 30a56 18 0 0 1 112 0"
      fill="none"
      stroke="#a98557"
      strokeWidth="6"
    />
    {PEEK.slice(0, count).map(([x, y, r, value]) => (
      <g
        key={value}
        data-part="peek"
        transform={`translate(${x} ${y}) rotate(${r}) scale(.27) translate(-50 -50)`}
      >
        <rect width="100" height="100" rx="16" fill="#e9d9b4" />
        <DicePips value={value} />
      </g>
    ))}
    <path
      d="M18 30l13 118q44 20 88 0l13-118q-3 19-57 19T18 30z"
      fill="#7d4634"
    />
    <path
      d="M96 48q33-4 36-18l-13 118q-14 8-32 10 14-50 9-110z"
      fill="#552c22"
    />
    <path
      d="M27 52l9 88"
      stroke="#a96a50"
      strokeWidth="7"
      strokeLinecap="round"
      opacity=".8"
    />
    <path
      d="M18 30q3 19 57 19t57-19l-1.5 12Q126 60 75 60T19.5 42z"
      fill="#c4965a"
    />
    <path d="M100 57q28-4 31-15l1-12q-3 13-32 18z" fill="#7d5730" />
    <path d="M30 134q45 20 90 0l-1.5 14q-43 20-87 0z" fill="#c4965a" />
    <path d="M96 145q14-3 24-11l-1.5 14q-11 6-23 9z" fill="#7d5730" />
    <path
      d="M75 74l19 25-19 25-19-25z"
      fill="none"
      stroke="#d8ab6c"
      strokeWidth="3.5"
    />
    <path d="M75 87l9 12-9 12-9-12z" fill="#d8ab6c" />
    <path
      d="M27 68q48 15 96 0M32 127q43 15 86 0"
      stroke="#e0b98f"
      strokeWidth="2"
      strokeDasharray="6 5"
      fill="none"
    />
  </svg>
);

export default DiceCupIcon;
