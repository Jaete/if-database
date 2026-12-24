import type { SVGProps } from 'react';

/** A mug of ale: table dressing. */
const AleMugIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 120 130" aria-hidden="true" {...props}>
    <ellipse
      cx="60"
      cy="112"
      rx="52"
      ry="14"
      fill="var(--prop-shadow, currentColor)"
      opacity="0.4"
    />
    <path
      d="M92 48h12q14 0 14 17t-14 19H92v-10h9q7 0 7-9t-7-8h-9z"
      fill="var(--prop-tin, currentColor)"
    />
    <path
      d="M14 38h80l-6 70q-34 12-68 0z"
      fill="var(--prop-wood, currentColor)"
    />
    <path
      d="M66 38h28l-6 70q-12 4-24 5z"
      fill="var(--prop-wood-lo, currentColor)"
    />
    <path
      d="M34 42l3 68M54 42l1 72M75 42l-2 71"
      stroke="var(--prop-seam, currentColor)"
      strokeWidth="2"
    />
    <path
      d="M15 54h78l-1 10H16zM18 90h72l-1 9H19z"
      fill="var(--prop-tin-hi, currentColor)"
    />
    <ellipse
      cx="54"
      cy="36"
      rx="42"
      ry="15"
      fill="var(--prop-foam, currentColor)"
    />
    <path
      d="M12 36c-4 16 8 20 12 10 6 10 16 6 16-2 8 8 18 6 20-2z"
      fill="var(--prop-foam, currentColor)"
    />
  </svg>
);

export default AleMugIcon;
