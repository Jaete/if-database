import type { SVGProps } from 'react';

/** The purse pushed across the table to the winner. */
const CoinPurseIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 250 200" aria-hidden="true" {...props}>
    <path
      d="M70 60C20 90 10 180 60 188h90c50-8 36-98-10-128z"
      fill="var(--prop-leather, currentColor)"
    />
    <path
      d="M116 60h24c46 30 60 120 10 128h-40c40-30 34-90 6-128z"
      fill="var(--prop-leather-lo, currentColor)"
    />
    <path
      d="M62 56h86l12-34q-54 16-110 0z"
      fill="var(--prop-leather-hi, currentColor)"
    />
    <path d="M60 52h90v12H60z" fill="var(--prop-brass, currentColor)" />
    <ellipse
      cx="176"
      cy="165"
      rx="21"
      ry="14"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      cx="176"
      cy="160"
      rx="21"
      ry="14"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M176 153l8 7-8 7-8-7z" fill="var(--prop-brass, currentColor)" />
    <ellipse
      cx="206"
      cy="181"
      rx="21"
      ry="14"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      cx="206"
      cy="176"
      rx="21"
      ry="14"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M206 169l8 7-8 7-8-7z" fill="var(--prop-brass, currentColor)" />
    <ellipse
      cx="226"
      cy="157"
      rx="21"
      ry="14"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      cx="226"
      cy="152"
      rx="21"
      ry="14"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M226 145l8 7-8 7-8-7z" fill="var(--prop-brass, currentColor)" />
    <ellipse
      cx="196"
      cy="143"
      rx="21"
      ry="14"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      cx="196"
      cy="138"
      rx="21"
      ry="14"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M196 131l8 7-8 7-8-7z" fill="var(--prop-brass, currentColor)" />
    <ellipse
      cx="160"
      cy="189"
      rx="21"
      ry="14"
      fill="var(--prop-brass-lo, currentColor)"
    />
    <ellipse
      cx="160"
      cy="184"
      rx="21"
      ry="14"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M160 177l8 7-8 7-8-7z" fill="var(--prop-brass, currentColor)" />
  </svg>
);

export default CoinPurseIcon;
