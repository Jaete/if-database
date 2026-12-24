import type { SVGProps } from 'react';

/** Keg tankard: the longest goal. */
const DiceBarrelIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 270 290" aria-hidden="true" {...props}>
    <ellipse cx="135" cy="262" rx="104" ry="24" fill="#0005" />
    <path
      d="M196 92h30q30 0 26 44-4 46-54 62l2-20q30-14 32-42 2-24-12-24h-24z"
      fill="#8c8f86"
    />
    <path
      d="M58 40h138l-10 66q32 40 18 142-68 30-150 0-14-102 16-142z"
      fill="#7a5233"
    />
    <path
      d="M140 40h56l-10 66q32 40 18 142-26 12-56 14 26-90-6-156z"
      fill="#583a23"
    />
    <path
      d="M84 110q-20 60-10 148M128 108q4 80 0 156M168 108q20 70 8 148"
      stroke="#3a2616"
      strokeWidth="3"
      fill="none"
    />
    <path d="M69 98h117l5 16H64zM51 206h157l-1 18H52z" fill="#9da097" />
    <ellipse cx="127" cy="40" rx="72" ry="24" fill="#f3e6c8" />
    <path
      d="M55 40c-8 32 14 36 22 16 10 20 28 14 28-2 14 14 32 10 34-4z"
      fill="#f3e6c8"
    />
    <ellipse cx="112" cy="33" rx="28" ry="8" fill="#fffaf0" />
  </svg>
);

export default DiceBarrelIcon;
