import type { SVGProps } from 'react';

/** Counter bell that banks the turn. The dome is grouped to ring. */
const DiceBellIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="-10 0 210 160" aria-hidden="true" {...props}>
    <ellipse cx="95" cy="132" rx="84" ry="20" fill="#3a2616" />
    <ellipse cx="95" cy="126" rx="84" ry="20" fill="#6d4d31" />
    <g data-part="dome">
      <path
        d="M27 118C27 70 56 44 95 44s68 26 68 74q-68 20-136 0z"
        fill="#c4965a"
      />
      <path
        d="M110 45c32 6 53 32 53 73q-20 7-46 9c16-28 14-58-7-82z"
        fill="#7d5730"
      />
      <path
        d="M42 98c4-22 16-36 34-42"
        stroke="#fbe3b4"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M27 112q68 20 136 0v8q-68 20-136 0z" fill="#e4bd83" />
      <rect x="87" y="26" width="16" height="20" fill="#7d5730" />
      <circle cx="95" cy="22" r="14" fill="#d8ab6c" />
      <circle cx="90" cy="17" r="5" fill="#fbe3b4" />
    </g>
  </svg>
);

export default DiceBellIcon;
