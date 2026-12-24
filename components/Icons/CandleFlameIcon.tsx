import type { SVGProps } from 'react';

/** Candle flame with its wick. */
const CandleFlameIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 26 46" aria-hidden="true" {...props}>
    <path
      d="M13 0c8 14 12 20 12 30a12 14 0 0 1-24 0C1 20 8 16 13 0z"
      fill="var(--prop-fire, currentColor)"
    />
    <path
      d="M13 14c4 8 7 12 7 18a7 10 0 0 1-14 0c0-6 5-10 7-18z"
      fill="var(--prop-fire-hi, currentColor)"
    />
    <path
      d="M13 34v12"
      stroke="var(--prop-wick, currentColor)"
      strokeWidth="2.5"
    />
  </svg>
);

export default CandleFlameIcon;
