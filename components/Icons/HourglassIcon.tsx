import type { SVGProps } from 'react';

/** Hourglass token: a creature that has just arrived. */
const HourglassIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 44 58" fill="currentColor" aria-hidden="true" {...props}>
    <path
      d="M9 7h26q1 14-9 22 10 8 9 22H9q-1-14 9-22Q8 21 9 7z"
      fill="var(--hourglass-glass, currentColor)"
    />
    <path
      d="M12 17h20q-2 7-10 12-8-5-10-12zM12 50q1-9 10-13 9 4 10 13z"
      fill="var(--hourglass-sand, currentColor)"
    />
    <path d="M4 2h36v7H4zM4 49h36v7H4z" />
  </svg>
);

export default HourglassIcon;
