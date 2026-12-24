import type { SVGProps } from 'react';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const DicePips = ({ value }: { value: number }) => (
  <>
    {PIPS[value].map(([x, y]) =>
      value === 1 ? (
        <g key="ace">
          <circle cx={x} cy={y} r="15" fill="#8c2f22" />
          <path d="M50 42l8 8-8 8-8-8z" fill="#f3e6c9" />
        </g>
      ) : (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="9.5" fill="#2f1d12" />
      )
    )}
  </>
);

interface IProps extends SVGProps<SVGSVGElement> {
  value: number;
  /** Cube side (with a shade layer) or flat die for the rules table. */
  variant?: 'side' | 'flat';
}

/** One face of a bone die. */
const DiceFaceIcon = ({ value, variant = 'flat', ...props }: IProps) => (
  <svg viewBox="0 0 100 100" aria-hidden="true" {...props}>
    {variant === 'side' ? (
      <>
        <rect width="100" height="100" rx="15" fill="#e2cfa6" />
        <rect x="4" y="4" width="92" height="92" rx="13" fill="#f5e9cd" />
        <path
          d="M12 82q30-7 52 4M70 12q14 8 17 22"
          stroke="#d9c396"
          strokeWidth="2"
          fill="none"
        />
        <DicePips value={value} />
        <rect
          data-part="shade"
          width="100"
          height="100"
          rx="15"
          fill="#26150a"
          opacity="0"
        />
      </>
    ) : (
      <>
        <rect width="100" height="100" rx="16" fill="#a98f63" />
        <rect x="5" y="4" width="90" height="88" rx="14" fill="#fdf6e6" />
        <DicePips value={value} />
      </>
    )}
  </svg>
);

export default DiceFaceIcon;
