import type { SVGProps } from 'react';

/** Brass candle holder; the rim lights up when it can be targeted. */
const CandleStandIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 150 80" aria-hidden="true" {...props}>
    <ellipse
      cx="75"
      cy="52"
      rx="73"
      ry="26"
      fill="var(--prop-shadow, currentColor)"
      opacity="0.45"
    />
    <ellipse
      cx="75"
      cy="44"
      rx="72"
      ry="26"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      data-part="rim"
      cx="75"
      cy="38"
      rx="70"
      ry="25"
      fill="var(--prop-brass, currentColor)"
      stroke="var(--prop-brass-hi, currentColor)"
      strokeWidth="2"
    />
    <ellipse
      cx="75"
      cy="35"
      rx="50"
      ry="16"
      fill="var(--prop-brass-lo, currentColor)"
    />
  </svg>
);

export default CandleStandIcon;
