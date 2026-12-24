import type { SVGProps } from 'react';

/** Lantern of the dice table. The flame is grouped to flicker. */
const DiceLampIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 150 215" aria-hidden="true" {...props}>
    <ellipse cx="75" cy="196" rx="70" ry="17" fill="#0006" />
    <path d="M42 40q33-46 66 0" stroke="#6e5b3b" strokeWidth="6" fill="none" />
    <path d="M48 50h54l-9-20H57z" fill="#a98557" />
    <path d="M78 30h15l9 20H84z" fill="#6e5b3b" />
    <path d="M36 50h78v12H36z" fill="#c4965a" />
    <path d="M42 62h66l8 108H34z" fill="#f0b765" opacity=".38" />
    <g data-part="flame">
      <path
        d="M75 84c13 20 21 31 21 47a21 23 0 0 1-42 0c0-16 9-27 21-47z"
        fill="#f29a3e"
      />
      <path
        d="M75 110c7 12 11 17 11 25a11 14 0 0 1-22 0c0-8 5-13 11-25z"
        fill="#ffe9a8"
      />
    </g>
    <rect x="60" y="152" width="30" height="20" fill="#ead9b6" />
    <path
      d="M42 62l-8 108M108 62l8 108M75 62v22"
      stroke="#6e5b3b"
      strokeWidth="5"
    />
    <path d="M28 168h94l7 24q-54 14-108 0z" fill="#c4965a" />
    <path d="M88 168h34l7 24q-18 5-38 6z" fill="#7d5730" />
  </svg>
);

export default DiceLampIcon;
