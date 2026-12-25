/**
 * Where things are on each table, so the stage moves them the same way on the
 * wide painted one and on the handheld one.
 */
import type { IKept, TSide } from '@/lib/diceGame/engine';
import type { IFelt } from '@/lib/diceGame/physics';
import { CUP_REST, STAGE, railLayout, type TPoint } from './layout';

/** Edge of a die, as drawn by its CSS. */
export const DIE_SIZE = 74;

/** Left, top, right and bottom of the places a resting die may take. */
export type TArea = [number, number, number, number];

export interface IPour {
  /** 1: the dice fly to the left. -1: to the right. */
  dir: number;
  /** Scale of the cup while it pours. */
  sc: number;
  /** Where the cup waits before tipping, and where it tips. */
  above: TPoint;
  tip: TPoint;
  /** Mouth of the tipped cup, and how much the drawn dice scatter there. */
  from: TPoint;
  jitter: TPoint;
  /** Simulated dice on a felt of another shape, in die units. */
  felt?: IFelt;
  toward?: [number, number];
  power: number;
}

export interface IGeometry {
  /** Edge of a die on the table. */
  die: () => number;
  /** Lowest stacking level of a die. */
  zBase: number;
  area: () => TArea;
  rest: (side: TSide) => [number, number, number];
  rail: (kept: IKept[], side: TSide) => ReturnType<typeof railLayout>;
  railScale: () => number;
  /** Where the cup collects the dice, and how they drop into it. */
  gather: (side: TSide) => {
    x: number;
    y: number;
    sc: number;
    spread: number;
    lift: number;
  };
  shake: (side: TSide) => {
    at: TPoint;
    /** The cup grows to this while shaken. */
    sc?: number;
    /** Where the cup goes for a hand at this point. */
    hold: (x: number, y: number) => TPoint;
  };
  /** Far apart spots on the felt. */
  spots: (n: number) => TPoint[];
  pour: (side: TSide, cupX: number) => IPour;
  /** How a drawn die may bounce off the far edge, and how long it rolls. */
  bounce: (
    from: TPoint,
    to: TPoint,
    side: TSide,
    dir: number
  ) => { wall: TPoint; short: number; chance: number; pace: number };
  /** Screen px per table px. */
  unit: (table: HTMLElement) => number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const farApart = (
  n: number,
  [l, t, r, b]: TArea,
  gapWanted: number,
  tries: number
) => {
  const out: TPoint[] = [];
  for (let i = 0; i < n; i++) {
    let best: TPoint = [(l + r) / 2, t];
    let bestGap = -1;
    for (let k = 0; k < tries; k++) {
      const p: TPoint = [rnd(l, r), rnd(t, b)];
      const gap = Math.min(
        999,
        ...out.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))
      );
      if (gap > bestGap) {
        bestGap = gap;
        best = p;
      }
      if (gap > gapWanted && k > 4) break;
    }
    out.push(best);
  }
  return out;
};

const WIDE_AREA: TArea = [462, 308, 1138, 488];

/** The painted 1600x900 table. */
export const WIDE: IGeometry = {
  die: () => DIE_SIZE,
  zBase: 0,
  area: () => WIDE_AREA,
  rest: (side) => CUP_REST[side],
  rail: railLayout,
  railScale: () => 0.54,
  gather: (side) => ({
    x: 800,
    y: side === 'you' ? 566 : 262,
    sc: 0.92,
    spread: 18,
    lift: 64,
  }),
  shake: (side) => ({
    at: side === 'you' ? [800, 640] : [960, 250],
    hold: (x, y) => [x, Math.max(150, y)],
  }),
  spots: (n) => farApart(n, WIDE_AREA, 118, 60),
  pour: (side, cupX) => {
    const dir =
      side === 'you' ? (cupX >= 800 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;
    const cx = 800 + dir * 318;
    const cy = side === 'you' ? 440 : 350;
    return {
      dir,
      sc: 0.96,
      above: [cx, cy - 46],
      tip: [cx - dir * 26, cy],
      from: [cx - dir * 92, cy + 18],
      jitter: [10, 24],
      power: 1,
    };
  },
  bounce: (from, to, _side, dir) => {
    const x = dir > 0 ? rnd(430, 452) : rnd(1148, 1170);
    const y = lerp(from[1], to[1], 0.5) + rnd(-50, 50);
    return {
      wall: [x, clamp(y, 300, 500)],
      short: 330,
      chance: 0.2,
      pace: 0.95,
    };
  },
  unit: (table) => table.getBoundingClientRect().width / STAGE.width,
};

/** Widths, in px, of the slots of the handheld rail. */
const HAND_STEP = 29;
const HAND_GAP = 8;
const HAND_DIE = 25;
/** Felt left unused next to the rim. */
const RIM = 13;
/** Die edge: small enough on a low or narrow felt for six to come to rest. */
const DIE_MIN = 36;
const DIE_MAX = 60;
/** The poured cup never gets smaller than for a die of this edge. */
const CUP_MIN = 46;

interface IBox {
  l: number;
  t: number;
  r: number;
  b: number;
}

/**
 * The handheld table is laid out by CSS; its places are read from the elements
 * marked with `data-slot` inside `root`.
 */
export const createHandGeometry = (root: HTMLElement) => {
  let size = 52;
  let width = 390;
  let felt: IBox = { l: 20, t: 200, r: 370, b: 420 };
  let rail = { x: 195, y: 450, w: 340 };
  let cups: Record<TSide, [number, number, number]> = {
    you: [195, 600, 0.7],
    opp: [300, 100, 0.4],
  };

  const box = (slot: string): IBox | null => {
    const el = root.querySelector(`[data-slot="${slot}"]`);
    if (!el) return null;
    const at = el.getBoundingClientRect();
    const all = root.getBoundingClientRect();
    return {
      l: at.left - all.left,
      t: at.top - all.top,
      r: at.right - all.left,
      b: at.bottom - all.top,
    };
  };

  /** Where the centre of a resting die may be. */
  const area = (): TArea => [
    felt.l + size * 0.68,
    felt.t + size * 0.62,
    felt.r - size * 0.68,
    Math.max(felt.t + size * 0.62, felt.b - size * 0.78),
  ];

  const cupScale = () => (0.96 * Math.max(CUP_MIN, size)) / DIE_SIZE;

  const geometry: IGeometry = {
    die: () => size,
    zBase: 20,
    area,
    rest: (side) => cups[side],
    rail: (kept) => {
      const widthOf = (g: IKept) =>
        Math.max(
          g.ids.length * 30,
          g.ids.length >= 4 ? 138 : g.ids.length >= 3 ? 104 : 40
        );
      const total = kept.reduce((n, g) => n + widthOf(g) + HAND_GAP, -HAND_GAP);
      // Shrinks when the groups would not fit.
      const fit = Math.min(1, rail.w / Math.max(1, total));
      const dice: Record<number, { x: number; y: number }> = {};
      let x = rail.x - (total * fit) / 2;
      const centers = kept.map((group) => {
        const center = x + (widthOf(group) * fit) / 2;
        group.ids.forEach((id, i) => {
          dice[id] = {
            x: center + (i - (group.ids.length - 1) / 2) * HAND_STEP * fit,
            y: rail.y,
          };
        });
        x += (widthOf(group) + HAND_GAP) * fit;
        return center;
      });
      return { dice, centers };
    },
    railScale: () => HAND_DIE / size,
    gather: (side) => ({
      x: clamp(cups[side][0], felt.l + 40, felt.r - 40),
      y: side === 'you' ? Math.min(felt.b + 26, cups.you[1]) : felt.t + 6,
      sc: cupScale(),
      spread: 12,
      lift: 44,
    }),
    shake: (side) => ({
      at:
        side === 'you'
          ? [cups.you[0], felt.b + 4]
          : [lerp(felt.l, felt.r, 0.6), felt.t + size * 1.3],
      sc: cupScale(),
      // Above the thumb, so the finger does not hide the mouth.
      hold: (x, y) => [
        clamp(x, 40, width - 40),
        Math.max(felt.t, y - DIE_SIZE * 0.62),
      ],
    }),
    spots: (n) => farApart(n, area(), size * 1.75, 90),
    // The cup tips on the thrower's corner and the dice cross on a diagonal.
    pour: (side, cupX) => {
      const up = side === 'you';
      const dir = up
        ? cupX >= width / 2 - 4
          ? 1
          : -1
        : Math.random() < 0.5
          ? 1
          : -1;
      const cx = dir > 0 ? felt.r - size * 0.7 : felt.l + size * 0.7;
      const cy = up ? felt.b - size * 0.5 : felt.t + size * 1.3;
      return {
        dir,
        sc: cupScale(),
        above: [cx, cy - size * 0.6],
        tip: [cx - dir * size * 0.3, cy],
        from: [cx - dir * size * 1.25, cy + size * 0.1],
        jitter: [8, 16],
        felt: {
          left: (felt.l + size * 0.08) / size,
          right: (felt.r - size * 0.08) / size,
          top: (felt.t + size * 0.05) / size,
          bottom: (felt.b - size * 0.2) / size,
        },
        toward: [-dir * 0.8, up ? -0.6 : 0.6],
        power: 0.9,
      };
    },
    bounce: (from, to, side) => {
      const [l, t, r, b] = area();
      const x = clamp(lerp(from[0], to[0], 0.5) + rnd(-50, 50), l, r);
      return {
        wall: [x, side === 'you' ? t : b],
        short: size * 3,
        chance: 0.3,
        pace: 1.1,
      };
    },
    // Laid out at its real size, never scaled.
    unit: () => 1,
  };

  /** Reads the layout again; false while there is none to read. */
  const measure = () => {
    const f = box('felt');
    const g = box('rail');
    const you = box('cup-you');
    const opp = box('cup-opp');
    if (!f || !g || !you || !opp || f.r - f.l < 40) return false;
    width = root.offsetWidth;
    felt = { l: f.l + RIM, t: f.t + RIM, r: f.r - RIM, b: f.b - RIM };
    size = clamp(
      Math.min((felt.r - felt.l) / 6.2, (felt.b - felt.t) / 3.6),
      DIE_MIN,
      DIE_MAX
    );
    // The note on a die shrinks with it; this keeps it readable.
    root.style.setProperty('--dice-why', String(Math.max(1, CUP_MIN / size)));
    rail = {
      x: (g.l + g.r) / 2,
      y: g.t + (g.b - g.t) * 0.37,
      w: g.r - g.l - 16,
    };
    const rest = (b: IBox): [number, number, number] => [
      (b.l + b.r) / 2,
      (b.t + b.b) / 2,
      (b.b - b.t) / 186,
    ];
    cups = { you: rest(you), opp: rest(opp) };
    return true;
  };

  return { ...geometry, measure };
};
