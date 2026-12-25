/** The outline of a balloon, tail included, as an SVG path. */
import type { TVoiceTone } from '@/lib/diceGame/voiceLines';

export type TTailSide = 'topo' | 'dir' | 'esq';

type TPoint = [number, number];

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

/** `tip` is where the tail points, measured from the box's own corner. */
export const balloonPath = (
  w: number,
  h: number,
  [tx, ty]: TPoint,
  side: TTailSide,
  tone: TVoiceTone | undefined,
  radius: number,
  tail: number
) => {
  // Clockwise; the tail comes out of the middle of one of them.
  const sides: [string, TPoint, TPoint][] = [
    ['topo', [0, 0], [w, 0]],
    ['dir', [w, 0], [w, h]],
    ['base', [w, h], [0, h]],
    ['esq', [0, h], [0, 0]],
  ];

  if (tone === 'grito') {
    const step = Math.max(11, tail * 1.7);
    const height = tail * 0.72;
    const points: TPoint[] = [];
    let n = 0;
    for (const [name, a, b] of sides) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / length;
      const dy = (b[1] - a[1]) / length;
      const spikes = Math.max(2, Math.round(length / step));
      const along = ((tx - a[0]) * dx + (ty - a[1]) * dy) / length;
      const mouth =
        name === side
          ? clamp(Math.round(along * spikes - 0.5), 0, spikes - 1)
          : -1;
      for (let i = 0; i < spikes; i++) {
        points.push([
          a[0] + (dx * length * i) / spikes,
          a[1] + (dy * length * i) / spikes,
        ]);
        if (i === mouth) {
          points.push([tx, ty]);
          continue;
        }
        const at = ((i + 0.5) / spikes) * length;
        const out = height * (0.65 + 0.35 * [1, 0.2, 0.8, 0.45, 0.95][n++ % 5]);
        points.push([a[0] + dx * at + dy * out, a[1] + dy * at - dx * out]);
      }
    }
    return `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
  }

  let d = `M${radius} 0`;
  sides.forEach(([name, a, b], index) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length;
    const dy = (b[1] - a[1]) / length;
    const on = (t: number) =>
      `${(a[0] + dx * t).toFixed(1)} ${(a[1] + dy * t).toFixed(1)}`;
    if (name === side) {
      const c = clamp(
        (tx - a[0]) * dx + (ty - a[1]) * dy,
        radius + tail,
        length - radius - tail
      );
      const out = (tx - a[0]) * dy - (ty - a[1]) * dx;
      const curve = (t: number, k: number) =>
        `${(a[0] + dx * t + dy * out * k).toFixed(1)} ${(a[1] + dy * t - dx * out * k).toFixed(1)}`;
      d += `L${on(c - tail)}Q${curve(c - tail * 0.35, 0.45)} ${tx} ${ty}`;
      d += `Q${curve(c + tail * 0.55, 0.3)} ${on(c + tail)}`;
    }
    const [, , end] = sides[(index + 1) % 4];
    const next = Math.hypot(end[0] - b[0], end[1] - b[1]);
    d += `L${on(length - radius)}Q${b[0]} ${b[1]} `;
    d += `${b[0] + ((end[0] - b[0]) / next) * radius} ${b[1] + ((end[1] - b[1]) / next) * radius}`;
  });
  return `${d}Z`;
};
