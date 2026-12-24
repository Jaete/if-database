import type { SVGProps } from 'react';

/** The hooded opponent across the table. Eyes are grouped to blink. */
const HoodedFigureIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 640 170" aria-hidden="true" {...props}>
    <path
      d="M70-10C90 60 150 96 214 112l30-34C300 60 350 60 400 78l28 34c64-16 122-52 142-122z"
      fill="var(--prop-cloak, currentColor)"
    />
    <path
      d="M400 78l28 34c64-16 122-52 142-122H430z"
      fill="var(--prop-cloak-lo, currentColor)"
    />
    <path
      d="M96-10c20 50 62 78 120 94M544-10c-20 50-62 78-120 94"
      stroke="var(--prop-seam, currentColor)"
      strokeWidth="4"
      fill="none"
    />
    <path
      d="M196 84c-14 8-20 28-10 42 12 14 40 12 50 0 8-12 6-34-6-44z"
      fill="var(--prop-skin, currentColor)"
    />
    <path
      d="M444 84c14 8 20 28 10 42-12 14-40 12-50 0-8-12-6-34 6-44z"
      fill="var(--prop-skin-lo, currentColor)"
    />
    <path
      d="M196 122l-4 14M210 126l0 14M224 122l4 13M444 122l4 14M430 126v14M416 122l-4 13"
      stroke="var(--prop-knuckle, currentColor)"
      strokeWidth="10"
      strokeLinecap="round"
    />
    <path
      d="M222-10C224 40 270 74 320 80c50-6 96-40 98-90z"
      fill="var(--prop-hood, currentColor)"
    />
    <path
      d="M250-10c4 38 34 62 70 66 36-4 66-28 70-66z"
      fill="var(--prop-void, currentColor)"
    />
    <path
      d="M320 80c50-6 96-40 98-90h-28c-4 38-34 62-70 66z"
      fill="var(--prop-cloak, currentColor)"
    />
    <g data-part="eyes" fill="var(--prop-eye, currentColor)">
      <path d="M286 20l22 7q-14 11-22-7z" />
      <path d="M354 20l-22 7q14 11 22-7z" />
    </g>
  </svg>
);

export default HoodedFigureIcon;
