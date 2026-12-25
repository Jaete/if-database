/** The NPC styles: how each one decides, and that none of them is hopeless. */
import assert from 'node:assert/strict';
import { createController } from '../lib/diceGame/controller';
import type { IDirector } from '../lib/diceGame/controller';
import {
  anyScore,
  botBanks,
  botPick,
  DICE_STYLES,
  reachChance,
  scoreAll,
} from '../lib/diceGame/rules';
import type { TDiceStyle } from '../lib/diceGame/rules';

const banks = (
  style: TDiceStyle | undefined,
  turn: number,
  left: number,
  mine: number,
  theirs: number,
  random?: () => number
) => botBanks(turn, left, mine, theirs, 4000, style, random);

// Bold: accepts a moderately risky throw while ahead, to widen the lead.
assert.equal(banks('arrojado', 400, 3, 3000, 1000), false);
assert.equal(banks('equilibrado', 400, 3, 3000, 1000), true);
assert.equal(banks(undefined, 600, 3, 3000, 1000), true);

// But never a bad one while ahead, however she is varied.
for (const random of [() => 0, () => 1]) {
  for (const theirs of [0, 1500, 2500]) {
    assert.equal(banks('arrojado', 300, 1, 3000, theirs, random), true);
    assert.equal(banks('arrojado', 300, 2, 3000, theirs, random), true);
    assert.equal(banks('arrojado', 900, 3, 3000, theirs, random), true);
  }
}

// Careful: wants clearly good odds, even behind or with the other about to win.
assert.equal(banks('conservador', 300, 3, 500, 3000), true);
assert.equal(banks('conservador', 250, 2, 0, 3800), true);
assert.equal(banks('conservador', 100, 3, 0, 0), false);

// Balanced: the same turn is kept when ahead and risked when behind.
assert.equal(banks('equilibrado', 400, 3, 2000, 2000), true);
assert.equal(banks('equilibrado', 300, 3, 3000, 1000), true);
assert.equal(banks('equilibrado', 450, 3, 1000, 3000), false);

/** Highest turn a style still throws three dice with. */
const nerve = (style: TDiceStyle, mine: number, theirs: number) => {
  let turn = 0;
  while (!banks(style, turn + 10, 3, mine, theirs)) turn += 10;
  return turn;
};
/** How many times bolder behind than ahead. */
const swingOf = (style: TDiceStyle) =>
  nerve(style, 1000, 3000) / nerve(style, 3000, 1000);
// Every style is bolder behind; balanced moves most, careful least.
assert.ok(swingOf('conservador') > 1);
assert.ok(swingOf('arrojado') > swingOf('conservador'));
assert.ok(swingOf('equilibrado') > swingOf('arrojado'));
// Level or ahead, the bold one stays above the other two.
for (const [mine, theirs] of [
  [2000, 2000],
  [3000, 1000],
]) {
  const bold = nerve('arrojado', mine, theirs);
  assert.ok(bold > nerve('equilibrado', mine, theirs));
  assert.ok(bold > nerve('conservador', mine, theirs));
}

// 1000 behind counts in full even in a long match.
assert.equal(botBanks(900, 3, 0, 1000, 8000, 'equilibrado'), false);
assert.equal(botBanks(900, 3, 0, 0, 8000, 'equilibrado'), true);

// "About to win": the chance of closing in one turn, 50% bold, 60% balanced.
assert.ok(reachChance(600, 6) >= 0.5 && reachChance(700, 6) < 0.5);
assert.ok(reachChance(500, 6) >= 0.6 && reachChance(600, 6) < 0.6);
assert.equal(banks('arrojado', 900, 3, 1000, 3400), false);
assert.equal(banks('equilibrado', 900, 1, 1000, 3400), true);
assert.equal(banks('equilibrado', 900, 1, 1000, 3500), false);

// The user's hand: triple 2 and two 5s (300), 1000 needed, opponent closing.
const hand = [2, 2, 2, 5, 5, 3];
assert.equal(scoreAll(hand.slice(0, 5))!.points, 300);
const table = { mine: 3000, theirs: 3700, goal: 4000 };
const kept = (style: TDiceStyle) =>
  botPick(hand, 0, { ...table, style })!.indexes;
// The bold one keeps all five and throws the last die alone, for six again.
assert.deepEqual(kept('arrojado'), [0, 1, 2, 3, 4]);
for (const random of [() => 0, () => 1]) {
  assert.equal(banks('arrojado', 300, 1, 3000, 3700, random), false);
}
// The calculated one keeps a lone 5: five dice reach 1000 more often.
assert.equal(kept('equilibrado').length, 1);
assert.ok(reachChance(950, 5) > reachChance(700, 1));
// Six again when that is what gets there.
assert.equal(
  botPick([1, 5, 2, 2, 2], 0, { ...table, style: 'arrojado' })!.indexes.length,
  5
);
// A winning set-aside is never passed over.
assert.equal(botPick(hand, 700, { ...table, style: 'arrojado' })!.points, 300);

// Every style takes a win on the spot.
for (const style of DICE_STYLES) {
  assert.equal(banks(style, 100, 5, 3900, 0), true, style);
}

// The variety comes only from the injected source, and stays near the limit.
assert.equal(
  banks('conservador', 150, 3, 0, 0, () => 0),
  false
);
assert.equal(
  banks('conservador', 150, 3, 0, 0, () => 1),
  true
);
assert.equal(
  banks('conservador', 100, 3, 0, 0, () => 1),
  false
);

// With no style the source is never asked.
banks(undefined, 300, 3, 0, 0, () => assert.fail('house bot drew a number'));

let seed = 12345;
const random = () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};

/** One match between two bots; returns the winning seat. */
const play = (
  styles: (TDiceStyle | undefined)[],
  first: number,
  goal: number
) => {
  const score = [0, 0];
  for (let who = first; ; who = 1 - who) {
    let turn = 0;
    let dice = 6;
    for (;;) {
      const values = Array.from(
        { length: dice },
        () => 1 + Math.floor(random() * 6)
      );
      if (!anyScore(values)) {
        turn = 0;
        break;
      }
      const [mine, theirs] = [score[who], score[1 - who]];
      const style = styles[who];
      const pick = botPick(values, turn, { style, mine, theirs, goal })!;
      turn += pick.points;
      const left = dice - pick.indexes.length;
      if (botBanks(turn, left, mine, theirs, goal, style, random)) break;
      dice = left || 6;
    }
    score[who] += turn;
    if (score[who] >= goal) return who;
  }
};

const MATCHES = Number(process.env.DICE_MATCHES ?? 1000);

/** Share of matches won by `a`, each side opening half of them. */
const winRate = (a?: TDiceStyle, b?: TDiceStyle, goal = 4000) => {
  let won = 0;
  for (let n = 0; n < MATCHES; n++) {
    if (play([a, b], n % 2, goal) === 0) won++;
  }
  return (100 * won) / MATCHES;
};

const report: Record<string, string> = {};
for (const goal of [2000, 4000, 8000]) {
  const check = (a: TDiceStyle, b?: TDiceStyle) => {
    const rate = winRate(a, b, goal);
    const name = `${goal} ${a} x ${b ?? 'casa'}`;
    report[name] = rate.toFixed(1);
    assert.ok(rate >= 35 && rate <= 65, `${name}: ${rate}`);
  };
  DICE_STYLES.forEach((style, i) => {
    check(style);
    DICE_STYLES.slice(i + 1).forEach((other) => check(style, other));
  });
}

/** The controller hands its style and source to the opponent. */
const controllerUsesStyle = async () => {
  const done = () => Promise.resolve();
  const director: IDirector = {
    reset: () => {},
    cancel: () => {},
    setRate: () => {},
    select: () => {},
    sound: () => {},
    aside: done,
    gather: done,
    shake: done,
    pour: done,
    cupHome: done,
  };
  let asked = 0;
  const controller = createController({
    director,
    clock: {
      now: () => Date.now(),
      setTimeout: (fn) => setImmediate(fn),
      clearTimeout: () => {},
    },
    // A lone 1 to keep: the styled opponent has to decide.
    rollDie: (() => {
      const faces = [1, 2, 3, 4, 6, 6];
      let n = 0;
      return () => faces[n++ % 6];
    })(),
    style: 'conservador',
    random: () => {
      asked++;
      return 0.5;
    },
  });
  controller.start(4000, 'opp');
  for (let i = 0; i < 200 && !asked; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  controller.dispose();
  assert.ok(asked > 0, 'style not consulted');
};

controllerUsesStyle()
  .then(() => {
    if (process.env.DICE_MATCHES) console.log(report);
    console.log('diceGameStyles ok');
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
