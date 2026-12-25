/**
 * Where a balloon fits: the free box, which of its sides it hugs, which one
 * the tail leaves from and where the mouth is. Px of the fixed stage on the
 * wide table, measured from the painted table on a phone.
 */
import type { TTailSide } from './shape';

export interface IPlace {
  x: [number, number];
  y: [number, number];
  hug: 'esq' | 'dir';
  side: TTailSide;
  mouth: [number, number];
  /** Largest and smallest font size. */
  font: [number, number];
  pad: [number, number];
  radius: number;
  tail: number;
  /** How far the painting steps aside (upright phone). */
  shift?: number;
}

const WIDE: IPlace = {
  x: [352, 672],
  y: [80, 154],
  hug: 'dir',
  side: 'dir',
  mouth: [762, 97],
  font: [23, 17],
  pad: [8, 18],
  radius: 14,
  tail: 13,
};

const WIDE_END: IPlace = {
  x: [70, 398],
  y: [150, 300],
  hug: 'dir',
  side: 'dir',
  mouth: [452, 232],
  font: [27, 20],
  pad: [14, 22],
  radius: 16,
  tail: 15,
};

export const widePlace = (ended: boolean) => (ended ? WIDE_END : WIDE);

/** `root` is the phone table; null while it is not all there. */
export const handPlace = (root: HTMLElement, ended: boolean): IPlace | null => {
  const find = (slot: string, from: ParentNode = root) =>
    from.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  const lying = window.matchMedia('(orientation: landscape)').matches;
  const room = find(lying && ended ? 'peek' : 'rival');
  const painting = room && find('window', room);
  const lanes = find('lanes');
  const exit = find('exit');
  const cup = find('cup-opp');
  if (!room || !painting || !lanes || !exit || !cup) return null;

  const w = painting.offsetWidth;
  const h = painting.offsetHeight;
  const top = room.offsetTop + painting.offsetTop;
  // The way out starts 60px in from the safe area.
  const left = exit.offsetLeft - 52;
  const base = (at: number) => room.offsetLeft + room.offsetWidth * at - w / 2;

  if (!lying) {
    const centre = base(0.5);
    const wanted = h < 110 ? 210 : 168;
    const shift = Math.max(
      30,
      Math.min(
        wanted - (centre + 0.4 * w - 30 - left),
        (room.offsetWidth - w) / 2
      )
    );
    const mouth: [number, number] = [centre + shift + 0.4 * w, top + 0.7 * h];
    return {
      x: [left, mouth[0] - 30],
      y: [
        exit.offsetTop + exit.offsetHeight + 2,
        ended ? room.offsetTop + room.offsetHeight : lanes.offsetTop - 2,
      ],
      hug: 'dir',
      side: 'dir',
      mouth,
      font: [16, 11],
      pad: [4, 10],
      radius: 10,
      tail: 8,
      shift,
    };
  }

  // Peeking over the bill, their head is cut higher up.
  const mouth: [number, number] = [
    base(0.66) + 0.45 * w,
    top + (ended ? 0.3 : 0.43) * h,
  ];
  if (ended) {
    // Above the bill, which starts 58px down.
    const sat = exit.offsetTop - 8;
    return {
      x: [Math.max(236, mouth[0] + 45), root.offsetWidth - left],
      y: [sat + 6, sat + 54],
      hug: 'esq',
      side: 'esq',
      mouth,
      font: [18, 12],
      pad: [6, 14],
      radius: 10,
      tail: 8,
    };
  }
  const bottom = lanes.offsetTop - 2;
  return {
    x: [left, cup.offsetLeft - 2],
    y: [Math.max(mouth[1] + 20, bottom - 90), bottom],
    hug: 'esq',
    side: 'topo',
    mouth,
    font: [18, 12],
    pad: [8, 13],
    radius: 11,
    tail: 9,
  };
};
