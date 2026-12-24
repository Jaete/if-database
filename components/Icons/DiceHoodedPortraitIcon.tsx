import type { SVGProps } from 'react';

/** Illustrated portrait of the dice opponent. Eyes are grouped to blink. */
const DiceHoodedPortraitIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 200 200" aria-hidden="true" {...props}>
    <defs>
      <radialGradient id="fb" cx=".22" cy=".3" r=".95">
        <stop offset="0" stopColor="#8a5a30" />
        <stop offset=".5" stopColor="#43291a" />
        <stop offset="1" stopColor="#1a100b" />
      </radialGradient>
      <linearGradient id="fh" x1="0" x2="1" y2=".25">
        <stop offset="0" stopColor="#8b6a52" />
        <stop offset=".5" stopColor="#5a4334" />
        <stop offset="1" stopColor="#2c201a" />
      </linearGradient>
      <radialGradient id="fv" cx=".42" cy=".85" r=".8">
        <stop offset="0" stopColor="#37241a" />
        <stop offset=".6" stopColor="#140d0a" />
        <stop offset="1" stopColor="#0a0605" />
      </radialGradient>
    </defs>
    <rect width="200" height="200" fill="url(#fb)" />
    <path
      d="M-6 206C0 164 26 146 58 136h84c32 10 58 28 64 70z"
      fill="#4b382c"
    />
    <path d="M118 136h24c32 10 58 28 64 70h-78z" fill="#281c16" />
    <path
      d="M18 206c4-26 14-42 32-54M182 206c-4-26-14-42-32-54"
      stroke="#6b5240"
      strokeWidth="3"
      fill="none"
    />
    <path
      d="M100 8C62 12 38 50 38 94c0 28 8 48 24 62 12 10 26 16 38 18 12-2 26-8 38-18 16-14 24-34 24-62 0-44-24-82-62-86z"
      fill="url(#fh)"
    />
    <path
      d="M100 8c14 16 34 34 40 66 6 34-2 62-18 90 24-10 40-34 40-70 0-44-24-82-62-86z"
      fill="#241a15"
      opacity=".75"
    />
    <path
      d="M100 8C82 24 62 44 57 76c-3 26 1 46 9 62"
      stroke="#b08a6b"
      strokeWidth="3"
      fill="none"
      strokeLinecap="round"
      opacity=".7"
    />
    <path
      d="M100 36c-24 4-39 28-39 58 0 32 16 56 39 62 23-6 39-30 39-62 0-30-15-54-39-58z"
      fill="url(#fv)"
    />
    <path
      d="M74 116c3 20 13 32 26 36 12-4 21-14 25-32-8 5-16 3-25 3s-18-1-26-7z"
      fill="#6e4a33"
    />
    <path d="M100 123c9 0 17 2 25-3-4 18-13 28-25 32z" fill="#3f291d" />
    <path
      d="M87 134q13-4 25 0"
      stroke="#24150e"
      strokeWidth="3"
      fill="none"
      strokeLinecap="round"
    />
    <path
      d="M94 142q6 2 12 0"
      stroke="#24150e"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
      opacity=".6"
    />
    <ellipse cx="82" cy="93" rx="17" ry="10" fill="#f0a23c" opacity=".16" />
    <ellipse cx="118" cy="93" rx="17" ry="10" fill="#f0a23c" opacity=".16" />
    <g data-part="eyes" fill="#f6c76c">
      <path d="M69 87l25 8q-15 11-25-8z" />
      <path d="M131 87l-25 8q15 11 25-8z" />
    </g>
    <path
      d="M62 156c12 10 26 16 38 18 12-2 26-8 38-18l6 14c-12 14-28 20-44 22-16-2-32-8-44-22z"
      fill="#6b5240"
    />
    <path
      d="M100 174c12-2 26-8 38-18l6 14c-12 14-28 20-44 22z"
      fill="#36271e"
    />
  </svg>
);

export default DiceHoodedPortraitIcon;
