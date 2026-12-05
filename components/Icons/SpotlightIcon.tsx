import { SVGProps } from 'react';

/** Mesa da trama: um painel largo ao lado de duas faixas empilhadas. */
const SpotlightIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M13.5 4v16M13.5 12H21" />
    <path d="M6 8.5h4.5M6 12h4.5M6 15.5h2.5" />
  </svg>
);

export default SpotlightIcon;
