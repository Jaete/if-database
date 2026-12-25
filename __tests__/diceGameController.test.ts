/** Whole matches through the controller, with a manual clock and no table. */
import assert from 'node:assert/strict';
import { createController } from '../lib/diceGame/controller';
import type { IDirector } from '../lib/diceGame/controller';
import { canBank, feltDice } from '../lib/diceGame/engine';
import { botPick, scoreAll } from '../lib/diceGame/rules';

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

const fakeClock = () => {
  let next = 0;
  let now = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    clearTimeout: (handle: unknown) => void timers.delete(handle as number),
    pending: () => timers.size,
    /** Lets the promises settle, then fires the earliest timer. */
    async step() {
      await new Promise((resolve) => setImmediate(resolve));
      const first = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!first) return;
      timers.delete(first[0]);
      now = first[1].at;
      first[1].fn();
    },
  };
};

const flush = () => new Promise((resolve) => setImmediate(resolve));

const cycle = (faces: number[]) => {
  let at = 0;
  return () => faces[at++ % faces.length];
};

const seeded = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return (seed % 6) + 1;
};

const playMatch = async (seed: number, goal: number) => {
  const clock = fakeClock();
  const controller = createController({
    director,
    clock,
    rollDie: seeded(seed),
  });

  // Every state the match goes through keeps the rules.
  controller.subscribe(() => {
    const { match } = controller.getSnapshot();
    for (const group of match.kept) {
      const values = group.ids.map((id) => match.dice[id].value);
      assert.equal(scoreAll(values)?.points, group.points, 'illegal set-aside');
    }
    assert.equal(match.dice.length, 6);
  });

  controller.start(goal);
  for (let step = 0; step < 20000; step++) {
    const { match, busy, bill } = controller.getSnapshot();
    if (bill) return { match, controller, clock };
    if (!busy && match.active === 'you') {
      if (match.phase === 'ready') assert.ok(controller.roll());
      else if (match.phase === 'choose') {
        // The test plays the human with the bot's choices.
        const felt = feltDice(match);
        const pick = botPick(
          felt.map((d) => d.value),
          match.turn
        )!;
        assert.equal(controller.bank(), false, 'nothing selected yet');
        pick.indexes.forEach((i) => controller.toggle(felt[i].id));
        const now = controller.getSnapshot().match;
        assert.ok(canBank(now));
        if (now.turn + pick.points >= 300) assert.ok(controller.bank());
        else assert.ok(controller.roll());
      }
    }
    await clock.step();
  }
  throw new Error(`match ${seed} did not finish`);
};

const main = async () => {
  const winners = new Set<string>();
  for (let seed = 1; seed <= 200; seed++) {
    const { match } = await playMatch(seed, 2000);
    assert.ok(match.winner);
    assert.ok(match.score[match.winner] >= 2000);
    winners.add(match.winner);
  }
  assert.equal(winners.size, 2);

  // The loser opens the rematch; leaving mid turn drops every timer.
  const { match, controller, clock } = await playMatch(7, 2000);
  controller.rematch();
  assert.equal(
    controller.getSnapshot().match.first,
    match.winner === 'you' ? 'opp' : 'you'
  );
  await clock.step();
  controller.toGoal();
  assert.equal(controller.getSnapshot().screen, 'goal');
  assert.equal(clock.pending(), 0);

  // The human cannot act during the opponent's turn.
  controller.start(4000, 'opp');
  assert.equal(controller.roll(), false);
  assert.equal(controller.bank(), false);
  controller.dispose();
  assert.equal(clock.pending(), 0);

  // Simulated dice: the faces the table reports are the throw.
  const landed = [2, 3, 4, 6, 2, 3];
  const time = fakeClock();
  const table = createController({
    director: { ...director, pour: () => Promise.resolve(landed) },
    clock: time,
    rollDie: () => 1,
  });
  table.start(4000);
  table.roll();
  await time.step();
  assert.deepEqual(
    table.getSnapshot().match.dice.map((d) => d.value),
    landed
  );
  assert.equal(table.getSnapshot().match.phase, 'bust');
  table.dispose();

  // Pause mid throw: the cup is still in the air when the rules open.
  let land = () => {};
  const airborne = new Promise<void>((done) => (land = done));
  let holdFirst = true;
  const hold = fakeClock();
  const held = createController({
    director: {
      ...director,
      gather: () => {
        if (!holdFirst) return done();
        holdFirst = false;
        return airborne;
      },
    },
    clock: hold,
    // Faces that score nothing together, so the throw busts.
    rollDie: cycle([2, 3, 4, 6, 2, 3]),
  });
  held.start(4000, 'opp');
  await hold.step();
  await flush();
  assert.equal(held.getSnapshot().busy, true);
  held.pause();
  held.pause();
  assert.equal(hold.pending(), 0, 'pause holds the timers');

  land();
  await flush();
  assert.equal(held.getSnapshot().match.active, 'opp');
  assert.match(held.getSnapshot().note ?? '', /Nada pontua/);
  assert.equal(hold.pending(), 0, 'the throw landed, the next beat waits');

  held.resume();
  held.resume();
  assert.equal(hold.pending(), 1, 'resume re-arms the held beat once');
  await hold.step();
  await flush();
  assert.equal(held.getSnapshot().match.active, 'you', 'the turn went on');
  assert.equal(hold.pending(), 0);
  held.dispose();

  // Outside a live match the pause does nothing; a reset clears a pause.
  const idle = fakeClock();
  const goal = createController({ director, clock: idle, rollDie: () => 1 });
  goal.pause();
  goal.resume();
  assert.equal(idle.pending(), 0);
  goal.start(4000, 'opp');
  assert.equal(idle.pending(), 1);
  goal.pause();
  assert.equal(idle.pending(), 0);
  goal.toGoal();
  goal.start(4000, 'opp');
  assert.equal(idle.pending(), 1, 'a new match is never held');
  goal.dispose();
  assert.equal(idle.pending(), 0);

  console.log('diceGameController ok');
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
