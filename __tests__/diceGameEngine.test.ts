import assert from 'node:assert/strict';
import {
  bankTurn,
  canBank,
  canRoll,
  closeTurn,
  createMatch,
  gatherDice,
  passTurn,
  selection,
  setAside,
  throwDice,
  toggleDie,
} from '../lib/diceGame/engine';
import type { IMatch } from '../lib/diceGame/engine';

const select = (match: IMatch, ids: number[]) => ids.reduce(toggleDie, match);
const roll = (match: IMatch, values: number[]) =>
  throwDice(gatherDice(match), values);

// A turn: only fully scoring selections may be set aside.
let m = createMatch(2000);
assert.ok(canRoll(m));
assert.ok(!canBank(m));
assert.equal(toggleDie(m, 0), m, 'nothing to select in the cup');
m = roll(m, [4, 6, 6, 1, 5, 5]);
assert.equal(m.phase, 'choose');
assert.ok(!canRoll(m), 'must set something aside');

const mixed = select(m, [0, 1, 3, 4]);
assert.deepEqual(selection(mixed).bad, [0, 1]);
assert.ok(!canRoll(mixed) && !canBank(mixed));
assert.equal(setAside(mixed), mixed);

m = select(m, [3, 4]);
m = setAside(m);
assert.equal(m.turn, 150);
assert.deepEqual(
  m.dice.filter((d) => d.where === 'rail').map((d) => d.id),
  [3, 4]
);
assert.equal(toggleDie(m, 3), m, 'dice on the rail stay there');

// Combinations never join dice of different throws.
m = roll(m, [6, 2, 3, 5]);
assert.equal(m.phase, 'choose');
assert.deepEqual(selection(select(m, [5, 0])).bad, [0]);
m = setAside(select(m, [5]));
assert.equal(m.turn, 200);

// All six set aside: the cup comes back full.
let six = setAside(
  select(roll(createMatch(2000), [2, 2, 2, 1, 1, 5]), [0, 1, 2, 3, 4, 5])
);
assert.equal(six.turn, 450);
six = gatherDice(six);
assert.equal(six.kept.length, 0);
assert.ok(six.dice.every((d) => d.where === 'cup'));
assert.equal(six.turn, 450);

// Bank and pass.
m = bankTurn(m);
assert.equal(m.score.you, 200);
assert.equal(m.best, 200);
assert.equal(m.phase, 'passing');
assert.equal(bankTurn(m), m);
m = passTurn(m);
assert.equal(m.active, 'opp');
assert.equal(m.turn, 0);
assert.ok(m.dice.every((d) => d.where === 'cup'));

// Bust: the turn points are lost.
let b = setAside(select(roll(createMatch(2000), [1, 2, 3, 4, 6, 6]), [0]));
b = roll(b, [2, 3, 4, 6, 6]);
assert.equal(b.phase, 'bust');
assert.equal(b.lost, 100);
assert.equal(b.busts, 1);
assert.deepEqual(b.history.at(-1), { side: 'you', points: 0, lost: 100 });
assert.equal(toggleDie(b, 1), b);
assert.ok(!canRoll(b) && !canBank(b));
b = passTurn(closeTurn(b));
assert.equal(b.active, 'opp');
assert.equal(b.score.you, 0);
assert.equal(b.turn, 0);

// The end.
let w = setAside(
  select(roll(createMatch(1000), [1, 1, 1, 2, 3, 4]), [0, 1, 2])
);
w = bankTurn(w);
assert.equal(w.phase, 'over');
assert.equal(w.winner, 'you');
assert.equal(passTurn(w), w);
assert.equal(gatherDice(w), w);
assert.ok(!canRoll(w) && !canBank(w));

console.log('diceGameEngine ok');
