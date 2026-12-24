import type { SVGProps } from 'react';

/** Dagger lying on the table: the attack prop. */
const TavernDaggerIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 310 90" aria-hidden="true" {...props}>
    <path d="M4 46L52 28h138v36H52z" fill="var(--prop-steel, currentColor)" />
    <path d="M4 46h186v18H52z" fill="var(--prop-steel-lo, currentColor)" />
    <path
      d="M40 46h140"
      stroke="var(--prop-steel-hi, currentColor)"
      strokeWidth="2"
    />
    <path
      d="M186 14h14q6 32 0 64h-14q-6-32 0-64z"
      fill="var(--prop-brass, currentColor)"
    />
    <path
      d="M194 14h6q6 32 0 64h-6z"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <rect
      x="200"
      y="34"
      width="78"
      height="24"
      rx="6"
      fill="var(--prop-leather, currentColor)"
    />
    <path
      d="M212 34l10 24M228 34l10 24M244 34l10 24M260 34l10 24"
      stroke="var(--prop-leather-lo, currentColor)"
      strokeWidth="4"
    />
    <circle cx="288" cy="46" r="16" fill="var(--prop-brass, currentColor)" />
    <circle cx="284" cy="42" r="7" fill="var(--prop-brass-hi, currentColor)" />
  </svg>
);

export default TavernDaggerIcon;
