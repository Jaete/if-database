/** The simulated throw: it always ends flat on the felt, and fairly. */
import assert from 'node:assert/strict';
import { createHandGeometry } from '../components/DiceGame/geometry';
import { createThrow, FELT } from '../lib/diceGame/physics';
import { topFace } from '../lib/diceGame/faces';

let seed = 7;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};

const THROWS = Number(process.env.DICE_THROWS ?? 120);
const faces = [0, 0, 0, 0, 0, 0];
let rerolls = 0;
let steps = 0;
let longest = 0;
const started = performance.now();

for (let n = 0; n < THROWS; n++) {
  const count = 1 + (n % 6 === 0 ? n % 5 : 5);
  const dir = n % 2 ? 1 : -1;
  const sim = createThrow({
    count,
    from: [(800 + dir * 226) / 74, 420 / 74],
    dir,
    power: 0.85 + random() * 0.5,
    aim: random() * 5 - 2.5,
    random,
  });
  let taken = 0;
  while (!sim.done && taken < 1200) {
    sim.step();
    taken++;
  }
  assert.ok(sim.done, `throw ${n} never settled`);
  steps += taken;
  longest = Math.max(longest, taken);
  rerolls += sim.rerolls;
  sim.values().forEach((value, i) => {
    const die = sim.die(i)!;
    const { up } = topFace(die.m);
    assert.ok(up >= 0.98, `throw ${n}: die ${i} tilted (${up})`);
    assert.ok(die.z < 0.15, `throw ${n}: die ${i} stacked (${die.z})`);
    assert.ok(die.x > FELT.left && die.x < FELT.right, 'left the felt');
    assert.ok(die.y > FELT.top && die.y < FELT.bottom, 'left the felt');
    assert.equal(topFace(die.m).value, value);
    faces[value - 1]++;
  });
}

const total = faces.reduce((a, b) => a + b);
const expected = total / 6;
const chi = faces.reduce((n, f) => n + (f - expected) ** 2 / expected, 0);
// 5 degrees of freedom: 20.5 is passed by chance one time in a thousand.
assert.ok(chi < 20.5, `faces are not even: ${faces} (chi2 ${chi})`);

if (process.env.DICE_THROWS) {
  console.log({
    faces,
    chi: chi.toFixed(2),
    rerolls,
    meanSeconds: (steps / THROWS / 90).toFixed(2),
    longestSeconds: (longest / 90).toFixed(2),
    msPerStep: ((performance.now() - started) / steps).toFixed(3),
  });
}
/** The phone tables: taller than wide, thrown up or down the felt. */
const SHAPES = [
  // Upright phone.
  { felt: { left: 0.5, right: 6.9, top: 3, bottom: 10.2 }, lengthwise: true },
  // Short phone: the smallest felt the layout makes.
  { felt: { left: 0.5, right: 6.9, top: 3, bottom: 6.1 }, lengthwise: false },
];

SHAPES.forEach(({ felt, lengthwise }, shape) => {
  const up = [0, 0, 0, 0, 0, 0];
  for (let n = 0; n < THROWS; n++) {
    const count = 1 + (n % 6 === 0 ? n % 5 : 5);
    const dir = n % 2 ? 1 : -1;
    const down = n % 4 < 2;
    const sim = createThrow({
      count,
      // From a corner, as the tipped cup.
      from: [
        dir > 0 ? felt.right - 1.3 : felt.left + 1.3,
        down ? felt.top + 1 : felt.bottom - 0.6,
      ],
      dir,
      felt,
      toward: [-dir * (lengthwise ? 0.6 : 0.8), down ? 0.6 : -0.6],
      power: (0.85 + random() * 0.5) * 0.9,
      aim: random() * 5 - 2.5,
      random,
    });
    let taken = 0;
    while (!sim.done && taken < 1200) {
      sim.step();
      taken++;
    }
    assert.ok(sim.done, `shape ${shape}: throw ${n} never settled`);
    sim.values().forEach((value, i) => {
      const die = sim.die(i)!;
      assert.ok(topFace(die.m).up >= 0.98, `shape ${shape}: tilted`);
      assert.ok(die.z < 0.15, `shape ${shape}: stacked`);
      assert.ok(die.x > felt.left && die.x < felt.right, 'left the felt');
      assert.ok(die.y > felt.top && die.y < felt.bottom, 'left the felt');
      up[value - 1]++;
    });
  }
  const mean = up.reduce((a, b) => a + b) / 6;
  const spread = up.reduce((n, f) => n + (f - mean) ** 2 / mean, 0);
  assert.ok(spread < 20.5, `shape ${shape}: faces are not even: ${up}`);
  if (process.env.DICE_THROWS) console.log({ shape, up, spread });
});

/**
 * The smallest phone tables, as measured in the browser (px: left, top, width,
 * height): six dice come to rest, apart, without running out the clock.
 */
const PHONES = {
  '320x568': {
    root: 320,
    felt: [10, 168.6, 300, 142.1],
    rail: [10, 315.8, 300, 48],
    'cup-you': [107.9, 432, 73.4, 76],
    'cup-opp': [202, 25.6, 60, 56.8],
  },
  '375x548': {
    root: 375,
    felt: [10, 165.3, 355, 125.9],
    rail: [10, 296.2, 355, 48],
    'cup-you': [125.3, 412, 87.7, 76],
    'cup-opp': [248.2, 24.7, 60, 54.8],
  },
  '568x320': {
    root: 568,
    felt: [200, 8, 176, 234],
    rail: [200, 246, 176, 64],
    'cup-you': [398.3, 156, 57.4, 104],
    'cup-opp': [126.4, 98, 60, 64],
  },
};

/** How deep two resting dice reach into each other, seen from above. */
const overlap = (a: number[][], b: number[][]) =>
  Math.min(
    ...[a, b].flatMap((square) =>
      [0, 1].map((i) => {
        const nx = square[i][1] - square[i + 1][1];
        const ny = square[i + 1][0] - square[i][0];
        const along = (s: number[][]) => s.map(([x, y]) => x * nx + y * ny);
        const [p, q] = [along(a), along(b)];
        return (
          Math.min(Math.max(...p), Math.max(...q)) -
          Math.max(Math.min(...p), Math.min(...q))
        );
      })
    )
  );

/** Corners of a die lying flat. */
const squareOf = ({ x, y, m }: { x: number; y: number; m: number[][] }) => {
  // The local axis that lies along the table.
  const axis = Math.abs(m[2][0]) < Math.abs(m[2][1]) ? 0 : 1;
  const a = Math.atan2(m[1][axis], m[0][axis]);
  return [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ].map(([i, j]) => [
    x + i * Math.cos(a) - j * Math.sin(a),
    y + i * Math.sin(a) + j * Math.cos(a),
  ]);
};

Object.entries(PHONES).forEach(([phone, slots]) => {
  const rect = ([left, top, width, height]: number[]) => ({
    getBoundingClientRect: () => ({
      left,
      top,
      right: left + width,
      bottom: top + height,
    }),
  });
  const root = {
    ...rect([0, 0, slots.root, 0]),
    offsetWidth: slots.root,
    style: { setProperty: () => {} },
    querySelector: (selector: string) =>
      rect(
        slots[selector.split('"')[1] as Exclude<keyof typeof slots, 'root'>]
      ),
  };
  const geometry = createHandGeometry(root as unknown as HTMLElement);
  geometry.measure();
  const edge = geometry.die();
  const seconds: number[] = [];
  for (let n = 0; n < THROWS; n++) {
    const way = geometry.pour(n % 2 ? 'you' : 'opp', n % 4 < 2 ? 0 : 999);
    const sim = createThrow({
      count: 6,
      from: [way.from[0] / edge, way.from[1] / edge],
      dir: way.dir,
      felt: way.felt,
      toward: way.toward,
      power: (1 + random() * 0.2) * way.power,
      aim: random() * 5 - 2.5,
      random,
    });
    let taken = 0;
    while (!sim.done && taken < 1200) {
      sim.step();
      taken++;
    }
    assert.ok(sim.done, `${phone}: throw ${n} never settled`);
    seconds.push(taken / 90);
    const dice = Array.from({ length: 6 }, (_, i) => sim.die(i)!);
    const squares = dice.map(squareOf);
    dice.forEach((die, i) => {
      assert.ok(die.z < 0.15, `${phone}: stacked`);
      for (let j = 0; j < i; j++) {
        const depth = overlap(squares[i], squares[j]);
        assert.ok(depth < 0.08, `${phone}: throw ${n} overlaps (${depth})`);
      }
    });
  }
  seconds.sort((a, b) => a - b);
  const late = seconds.filter((s) => s > 6).length;
  const median = seconds[seconds.length >> 1];
  assert.ok(late <= THROWS * 0.08, `${phone}: ${late} throws out of time`);
  assert.ok(median < 2.6, `${phone}: typical throw of ${median}s`);
  if (process.env.DICE_THROWS) console.log({ phone, edge, late, median });
});

console.log('diceGamePhysics ok');
