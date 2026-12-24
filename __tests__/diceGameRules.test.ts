import assert from 'node:assert/strict';
import {
  anyScore,
  botBanks,
  botPick,
  scoreAll,
  subsets,
} from '../lib/diceGame/rules';

const points = (values: number[]) => scoreAll(values)?.points ?? null;

// Singles, triples and each extra equal die.
const cases: [number[], number][] = [
  [[1], 100],
  [[5], 50],
  [[1, 1], 200],
  [[5, 5], 100],
  [[1, 5], 150],
  [[1, 1, 1], 1000],
  [[1, 1, 1, 1], 2000],
  [[1, 1, 1, 1, 1], 4000],
  [[1, 1, 1, 1, 1, 1], 8000],
  [[2, 2, 2], 200],
  [[3, 3, 3], 300],
  [[4, 4, 4], 400],
  [[5, 5, 5], 500],
  [[6, 6, 6], 600],
  [[4, 4, 4, 4], 800],
  [[4, 4, 4, 4, 4], 1600],
  [[6, 6, 6, 6, 6, 6], 4800],
  [[2, 2, 2, 3, 3, 3], 500],
  [[2, 2, 2, 1, 5], 350],
  [[1, 2, 3, 4, 5], 500],
  [[2, 3, 4, 5, 6], 750],
  [[1, 2, 3, 4, 5, 6], 1500],
  [[1, 1, 2, 3, 4, 5], 600],
  [[1, 2, 3, 4, 5, 5], 550],
  [[2, 3, 4, 5, 5, 6], 800],
  [[5, 4, 3, 2, 1], 500],
];
for (const [values, expected] of cases) {
  assert.equal(points(values), expected, values.join());
}

// Every die must score.
for (const values of [
  [],
  [2],
  [3],
  [4],
  [6],
  [2, 2],
  [6, 6],
  [1, 2],
  [1, 2, 3, 4],
  [1, 2, 3, 4, 6],
  [3, 4, 5, 6],
  [2, 2, 3, 3, 4, 4],
  [4, 6, 1, 5],
]) {
  assert.equal(points(values), null, values.join());
}

assert.equal(anyScore([2, 3, 4, 6, 6, 2]), false);
assert.equal(anyScore([2, 3, 4, 6, 6, 5]), true);
assert.equal(subsets([2, 3]).length, 0);
assert.equal(subsets([1, 5]).length, 3);

// The bot only ever picks a legal set-aside, for every possible throw.
for (let size = 1; size <= 6; size++) {
  for (let n = 0; n < 6 ** size; n++) {
    const values = Array.from(
      { length: size },
      (_, i) => (Math.floor(n / 6 ** i) % 6) + 1
    );
    const pick = botPick(values, 0);
    if (!anyScore(values)) {
      assert.equal(pick, undefined);
      continue;
    }
    assert.ok(pick && pick.indexes.length > 0);
    assert.equal(new Set(pick.indexes).size, pick.indexes.length);
    assert.equal(points(pick.indexes.map((i) => values[i])), pick.points);
  }
}

assert.equal(botBanks(100, 3, 3900, 0, 4000), true, 'banking wins');
assert.equal(botBanks(100, 5, 0, 0, 4000), false);
assert.equal(botBanks(1500, 2, 0, 0, 4000), true);

console.log('diceGameRules ok');
