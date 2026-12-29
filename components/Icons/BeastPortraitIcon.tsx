import type { SVGProps } from 'react';

/** Stands in for the art of an animal that has none. */
const BeastPortraitIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 100 100"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <path
      d="M36 38 Q22 30 15 34 Q20 47 35 47M64 38 Q78 30 85 34 Q80 47 65 47M42 66 Q36 84 26 104H74Q64 84 58 66"
      fill="currentColor"
      fillOpacity="0.08"
    />
    <path
      d="M50 26 Q66 26 65 45 Q63 57 58 66 Q55 73 50 73 Q45 73 42 66 Q37 57 35 45 Q34 26 50 26Z"
      fill="currentColor"
      fillOpacity="0.08"
    />
    <path d="M46 65 Q50 62 54 65 Q53 69 50 69 Q47 69 46 65Z" strokeWidth="1" />
  </svg>
);

export default BeastPortraitIcon;
