import { SVGProps } from 'react';

/** Seta para a esquerda (voltar, anterior). */
const ChevronLeftIcon = (props: SVGProps<SVGSVGElement>) => (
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
    <path d="m15 6-6 6 6 6" />
  </svg>
);

export default ChevronLeftIcon;
