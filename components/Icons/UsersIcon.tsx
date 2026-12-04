import { SVGProps } from 'react';

const UsersIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c.7-3.3 3-5 6-5s5.3 1.7 6 5M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.6.6 2.6 2 3 4.7" />
  </svg>
);

export default UsersIcon;
