import { SVGProps } from 'react';

/** Linha única: um bloco na largura toda. */
const RowSingleIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <rect x="4" y="6" width="16" height="12" rx="2" />
  </svg>
);

export default RowSingleIcon;
