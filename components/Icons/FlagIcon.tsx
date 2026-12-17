import { SVGProps } from 'react';

/** Bandeira (tópico, marco). */
const FlagIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
  </svg>
);

export default FlagIcon;
