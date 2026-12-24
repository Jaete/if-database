import type { SVGProps } from 'react';

/** Ale mug of the dice table. */
const DiceMugIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 120 130" aria-hidden="true" {...props}>
    <ellipse cx="60" cy="112" rx="52" ry="14" fill="#0005" />
    <path
      d="M92 48h12q14 0 14 17t-14 19H92v-10h9q7 0 7-9t-7-8h-9z"
      fill="#8c8f86"
    />
    <path d="M14 38h80l-6 70q-34 12-68 0z" fill="#7a5233" />
    <path d="M66 38h28l-6 70q-12 4-24 5z" fill="#583a23" />
    <path
      d="M34 42l3 68M54 42l1 72M75 42l-2 71"
      stroke="#3a2616"
      strokeWidth="2"
    />
    <path d="M15 54h78l-1 10H16zM18 90h72l-1 9H19z" fill="#9da097" />
    <ellipse cx="54" cy="36" rx="42" ry="15" fill="#f3e6c8" />
    <path
      d="M12 36c-4 16 8 20 12 10 6 10 16 6 16-2 8 8 18 6 20-2z"
      fill="#f3e6c8"
    />
    <ellipse cx="46" cy="32" rx="16" ry="5" fill="#fffaf0" />
  </svg>
);

export default DiceMugIcon;
