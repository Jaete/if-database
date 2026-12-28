import type { SVGProps } from 'react';

/** The scalloped ring around a medal. Theme colors through custom properties. */
function MedalFrameIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" {...props}>
      <circle
        cx="50"
        cy="50"
        r="44"
        stroke="currentColor"
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray="0 13.823"
      />
      <circle cx="50" cy="50" r="46" fill="currentColor" />
      <circle
        cx="50"
        cy="50"
        r="42"
        fill="var(--color-bg)"
        stroke="var(--color-accent)"
        strokeWidth="2"
      />
    </svg>
  );
}

export default MedalFrameIcon;
