import { SVGProps } from 'react';

/** Linha dupla: dois blocos lado a lado. */
const RowPairIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <rect x="3" y="6" width="8" height="12" rx="2" />
    <rect x="13" y="6" width="8" height="12" rx="2" />
  </svg>
);

export default RowPairIcon;
