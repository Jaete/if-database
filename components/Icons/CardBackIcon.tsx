import type { SVGProps } from 'react';

/** Ornament on the back of a game card. */
const CardBackIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 156 218" fill="none" aria-hidden="true" {...props}>
    <rect x="8" y="8" width="140" height="202" rx="4" stroke="currentColor" />
    <path d="M78 24l56 85-56 85-56-85z" stroke="currentColor" />
    <path
      d="M78 54l36 55-36 55-36-55z"
      stroke="currentColor"
      strokeWidth="2"
      opacity="0.6"
    />
    <path d="M78 86l15 23-15 23-15-23z" fill="currentColor" />
    <path
      d="M8 40L40 8M148 40L116 8M8 178l32 32M148 178l-32 32"
      stroke="currentColor"
      strokeWidth="1.5"
      opacity="0.6"
    />
  </svg>
);

export default CardBackIcon;
