import type { SVGProps } from 'react';

/**
 * Small brass speaking horn on a wooden stand. `data-part` marks the sound
 * waves, shown while voices are on, and the cork that plugs it when off.
 */
const VoiceHornIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 120 100" aria-hidden="true" {...props}>
    <ellipse
      cx="54"
      cy="90"
      rx="44"
      ry="8"
      fill="var(--prop-shadow, currentColor)"
      opacity="0.45"
    />
    <path d="M28 80h52v10H28z" fill="var(--prop-wood, currentColor)" />
    <path d="M58 80h22v10H58z" fill="var(--prop-wood-lo, currentColor)" />
    <path d="M48 56h10v24H48z" fill="var(--prop-brass, currentColor)" />
    <path
      d="M16 40h20l42-28v70L36 58H16z"
      fill="var(--prop-brass, currentColor)"
    />
    <path d="M36 40l42-28v28H36z" fill="var(--prop-brass-hi, currentColor)" />
    <path d="M10 37h8v24h-8z" fill="var(--prop-leather, currentColor)" />
    <ellipse
      cx="78"
      cy="47"
      rx="11"
      ry="36"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <ellipse
      cx="78"
      cy="47"
      rx="6"
      ry="28"
      fill="var(--prop-wick, currentColor)"
    />
    <g
      data-part="waves"
      fill="none"
      stroke="var(--prop-brass-hi, currentColor)"
      strokeWidth="5"
      strokeLinecap="round"
    >
      <path d="M96 34q8 13 0 26" />
      <path d="M106 24q15 23 0 46" />
    </g>
    <g data-part="cork">
      <path d="M76 31l24 5v22l-24 5z" fill="var(--prop-wood, currentColor)" />
      <ellipse
        cx="100"
        cy="47"
        rx="5"
        ry="11"
        fill="var(--prop-wood-lo, currentColor)"
      />
    </g>
  </svg>
);

export default VoiceHornIcon;
