import { SVGProps } from 'react';

const SheetOneIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <rect x="4" y="4" width="16" height="16" rx="1" />
    <path d="M4 9h16M10 9v11" />
  </svg>
);

export default SheetOneIcon;
