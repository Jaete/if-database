import type { SVGProps } from 'react';
import type { TKitActionResource } from '@/db/classes/classKit.d';
import type { TUsageKind } from '@/lib/classView/usage';

/** One face per action of the turn: top, right, bottom and left. */
const FACES: [TKitActionResource, string][] = [
  ['standard', 'M10 1.2 13.9 5.1 10 9 6.1 5.1Z'],
  ['bonus', 'M18.8 10 14.9 13.9 11 10 14.9 6.1Z'],
  ['reaction', 'M10 18.8 6.1 14.9 10 11 13.9 14.9Z'],
  ['movement', 'M1.2 10 5.1 6.1 9 10 5.1 13.9Z'],
];

/** Spend no action, but the player decides or plays it. */
const FILLED_CENTER: TUsageKind[] = ['conditional', 'free', 'narrative'];

interface IProps extends SVGProps<SVGSVGElement> {
  kind: TUsageKind;
  /** Of a combined action. */
  resources?: TKitActionResource[];
}

const spentBy = (kind: TUsageKind, resources: TKitActionResource[] = []) => {
  if (kind === 'full') return FACES.map(([face]) => face);
  if (kind === 'combined') return resources;
  return FACES.map(([face]) => face).filter((face) => face === kind);
};

/** The activation diamond. Faces not spent carry `data-off`, for styling. */
const ActivationIcon = ({ kind, resources, ...props }: IProps) => {
  const spent = spentBy(kind, resources);
  const whole = !spent.length && kind !== 'combined';
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" {...props}>
      {whole ? (
        <>
          <path
            d="M10 1.8 18.2 10 10 18.2 1.8 10Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray={kind === 'varies' ? '2.6 2.2' : undefined}
          />
          {FILLED_CENTER.includes(kind) && (
            <path d="M10 6.6 13.4 10 10 13.4 6.6 10Z" fill="currentColor" />
          )}
        </>
      ) : (
        FACES.map(([face, d]) => (
          <path
            key={face}
            d={d}
            strokeWidth="0.9"
            stroke="currentColor"
            fill={spent.includes(face) ? 'currentColor' : 'none'}
            data-off={spent.includes(face) ? undefined : true}
          />
        ))
      )}
    </svg>
  );
};

export default ActivationIcon;
