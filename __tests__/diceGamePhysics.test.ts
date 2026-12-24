/** The simulated throw: it always ends flat on the felt, and fairly. */
import assert from 'node:assert/strict';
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
console.log('diceGamePhysics ok');
