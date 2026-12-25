import { useId } from 'react';
import type { SVGProps } from 'react';

/** Wax seal behind the rematch button. */
const DiceSealIcon = (props: SVGProps<SVGSVGElement>) => {
  const wax = useId();

  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" {...props}>
      <defs>
        <radialGradient id={wax} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#b8452f" />
          <stop offset="1" stopColor="#6b1c10" />
        </radialGradient>
      </defs>
      <path
        d="M50 9.5Q59.4 2.9 65.9 11.7Q75.9 11.3 78.3 21.7Q89.6 23.6 87.9 34.3Q95.3 41 90.8 50Q97 59.3 86.8 65.2Q88.9 76 79.1 79.1Q76.2 89.2 65.5 87.3Q59.4 97.3 50 91.6Q40.9 95.6 34.6 87.1Q23.5 89.7 21 79Q11 76.1 12.5 65.5Q2.8 59.4 10.1 50Q4.2 40.9 11.8 34.2Q10.6 23.7 21.2 21.2Q23.3 10.1 34.3 12Q40.9 4.5 50 9.5Z"
        fill={`url(#${wax})`}
      />
      <circle
        cx="50"
        cy="50"
        r="33"
        fill="#8a2a1a"
        stroke="#5a150b"
        strokeWidth="1.5"
      />
      <path
        d="M24 34Q32 19 48 17"
        stroke="#fff5"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
};

export default DiceSealIcon;
