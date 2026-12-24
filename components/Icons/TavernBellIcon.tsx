import type { SVGProps } from 'react';

/** Counter bell: passes the turn. The dome is grouped so it can swing. */
const TavernBellIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 190 160" aria-hidden="true" {...props}>
    <ellipse
      cx="95"
      cy="132"
      rx="84"
      ry="20"
      fill="var(--prop-wood-lo, currentColor)"
    />
    <ellipse
      cx="95"
      cy="126"
      rx="84"
      ry="20"
      fill="var(--prop-wood, currentColor)"
    />
    <g data-part="dome">
      <path
        d="M27 118C27 70 56 44 95 44s68 26 68 74q-68 20-136 0z"
        fill="var(--prop-brass, currentColor)"
      />
      <path
        d="M110 45c32 6 53 32 53 73q-20 7-46 9c16-28 14-58-7-82z"
        fill="var(--prop-brass-lo, currentColor)"
      />
      <path
        d="M42 98c4-22 16-36 34-42"
        stroke="var(--prop-brass-hi, currentColor)"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M27 112q68 20 136 0v8q-68 20-136 0z"
        fill="var(--prop-brass-hi, currentColor)"
      />
      <rect
        x="87"
        y="26"
        width="16"
        height="20"
        fill="var(--prop-brass-lo, currentColor)"
      />
      <circle cx="95" cy="22" r="14" fill="var(--prop-brass, currentColor)" />
      <circle cx="90" cy="17" r="5" fill="var(--prop-brass-hi, currentColor)" />
    </g>
  </svg>
);

export default TavernBellIcon;
