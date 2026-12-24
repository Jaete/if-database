import type { SVGProps } from 'react';

/**
 * Small wooden music box. `data-part` marks the lid, which closes when the
 * music is off, and the notes, which only show while it plays.
 */
const MusicBoxIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 120 100" aria-hidden="true" {...props}>
    <ellipse
      cx="60"
      cy="90"
      rx="52"
      ry="8"
      fill="var(--prop-shadow, currentColor)"
      opacity="0.45"
    />
    <g data-part="notes" fill="var(--prop-brass-hi, currentColor)">
      <ellipse cx="88" cy="30" rx="6" ry="4.5" />
      <path d="M92 30V8l12 6v6l-9-4v14z" />
      <ellipse cx="26" cy="22" rx="5" ry="4" />
      <path d="M29 22V4h3v18z" />
    </g>
    <g data-part="lid">
      <path d="M18 52l8-22h68l8 22z" fill="var(--prop-wood, currentColor)" />
      <path d="M28 48l5-13h54l5 13z" fill="var(--prop-leather, currentColor)" />
    </g>
    <path d="M18 52h84v36H18z" fill="var(--prop-wood, currentColor)" />
    <path d="M78 52h24v36H78z" fill="var(--prop-wood-lo, currentColor)" />
    <path
      d="M18 52h84v6H18zM18 82h84v6H18z"
      fill="var(--prop-brass, currentColor)"
    />
    <rect
      x="53"
      y="62"
      width="14"
      height="14"
      rx="2"
      fill="var(--prop-brass-hi, currentColor)"
    />
    <path d="M58 66h4v7h-4z" fill="var(--prop-wick, currentColor)" />
    <path
      d="M102 68h10v-8"
      stroke="var(--prop-brass, currentColor)"
      strokeWidth="4"
      fill="none"
      strokeLinecap="round"
    />
    <circle cx="112" cy="58" r="5" fill="var(--prop-brass-hi, currentColor)" />
  </svg>
);

export default MusicBoxIcon;
