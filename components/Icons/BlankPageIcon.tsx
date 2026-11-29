import { SVGProps } from 'react';

const BlankPageIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    aria-hidden="true"
    {...props}
  >
    <rect x="2.5" y="1.75" width="11" height="12.5" rx="1.5" />
    <path d="M5 5.5h6M5 8.5h3" />
    <path d="M5 11.5h6" strokeDasharray="1.2 1.8" />
  </svg>
);

export default BlankPageIcon;
