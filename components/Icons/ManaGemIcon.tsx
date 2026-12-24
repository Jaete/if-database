import type { SVGProps } from 'react';

/** Faceted mana crystal, shaded from `currentColor`. */
const ManaGemIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 34 40" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M17 1l15 10v18L17 39 2 29V11z" />
    <path d="M17 1l15 10-15 7L2 11z" fill="white" opacity="0.4" />
    <path d="M17 18l15-7v18L17 39z" fill="black" opacity="0.35" />
    <path
      d="M17 1l15 10v18L17 39 2 29V11z"
      fill="none"
      stroke="var(--gem-edge, currentColor)"
      strokeWidth="1.4"
    />
  </svg>
);

export default ManaGemIcon;
