import type { SVGProps } from 'react';

const ReplyIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M4 5h16v11H9l-5 4V5Z" />
    <path d="M9 10h6" />
  </svg>
);

export default ReplyIcon;
