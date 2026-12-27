import { SVGProps } from 'react';

const GaugeIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="M4.5 18a9 9 0 1 1 15 0M12 14l4-4.5" />
    <path d="M12 14h0.01" strokeWidth="3" />
  </svg>
);

export default GaugeIcon;
