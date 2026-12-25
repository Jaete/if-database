import { useId } from 'react';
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
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="9.5" fill="#2a180d" />
          <path
            d={`M${x - 7} ${y + 6}a9.5 9.5 0 0 0 14 0`}
            stroke="#fff3d0"
            strokeOpacity=".55"
            strokeWidth="2"
            fill="none"
          />
        </g>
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
const DiceFaceIcon = ({ value, variant = 'flat', ...props }: IProps) => {
  const bone = useId();

  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" {...props}>
      {variant === 'side' ? (
        <>
          <defs>
            <radialGradient id={bone} cx=".38" cy=".32" r=".85">
              <stop offset="0" stopColor="#fbf0d2" />
              <stop offset=".6" stopColor="#ecd9ae" />
              <stop offset="1" stopColor="#c9a970" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" rx="15" fill="#c2a269" />
          <rect
            x="3"
            y="3"
            width="94"
            height="94"
            rx="14"
            fill={`url(#${bone})`}
          />
          <path
            d="M12 82q30-7 52 4M70 12q14 8 17 22M20 16q8 10 6 26"
            stroke="#b8965c"
            strokeOpacity=".6"
            strokeWidth="1.6"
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
          <rect width="100" height="100" rx="16" fill="#8f7143" />
          <rect x="5" y="4" width="90" height="88" rx="14" fill="#f8ecce" />
          <DicePips value={value} />
        </>
      )}
    </svg>
  );
};

export default DiceFaceIcon;
