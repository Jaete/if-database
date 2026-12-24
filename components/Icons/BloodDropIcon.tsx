import type { SVGProps } from 'react';

/** A drop: the health of a creature card. */
const BloodDropIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M12 2c5 7 7 10 7 13a7 7 0 0 1-14 0c0-3 2-6 7-13z" />
  </svg>
);

export default BloodDropIcon;
