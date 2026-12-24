import type { SVGProps } from 'react';

/** Smoke of a candle that went out. */
const SmokeWispIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 30 90" aria-hidden="true" {...props}>
    <path
      d="M15 90C2 70 28 58 14 38S20 14 14 0"
      stroke="currentColor"
      strokeWidth="5"
      fill="none"
      strokeLinecap="round"
    />
  </svg>
);

export default SmokeWispIcon;
