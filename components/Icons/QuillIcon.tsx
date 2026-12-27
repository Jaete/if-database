import { SVGProps } from 'react';

const QuillIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M20 4c-7 1-11.5 5.5-13 13M20 4c-0.5 5.5-4 9.5-10 11M4 20l3-3" />
  </svg>
);

export default QuillIcon;
