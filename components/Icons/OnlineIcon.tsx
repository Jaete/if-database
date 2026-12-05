import { SVGProps } from 'react';

/** Quem está no fórum: duas pessoas e o ponto de "ao vivo". */
const OnlineIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c.7-3.4 3-5.2 6-5.2s5.3 1.8 6 5.2" />
    <circle cx="18" cy="6" r="2" fill="currentColor" stroke="none" />
  </svg>
);

export default OnlineIcon;
