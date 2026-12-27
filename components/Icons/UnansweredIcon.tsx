import { SVGProps } from 'react';

const UnansweredIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M4 5h16v11h-8l-4.5 3.5V16H4z" />
    <path d="M8.5 10.5h0.01M12 10.5h0.01M15.5 10.5h0.01" strokeWidth="2.4" />
  </svg>
);

export default UnansweredIcon;
