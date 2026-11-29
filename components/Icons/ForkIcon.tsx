import { SVGProps } from 'react';

const ForkIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <path d="M8 14.5V9M8 9 3.5 4M8 9l4.5-5" />
    <path d="M3 6.5V3.5h3M13 6.5V3.5h-3" />
  </svg>
);

export default ForkIcon;
