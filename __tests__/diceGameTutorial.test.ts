// The guided match: every scripted step is a legal move under the real rules,
// Osric really makes the plays he narrates, and the last bank wins.
import assert from 'node:assert/strict';
import { createController } from '../lib/diceGame/controller';
import type { IDirector } from '../lib/diceGame/controller';
import { canBank, feltDice } from '../lib/diceGame/engine';
import { scoreAll } from '../lib/diceGame/rules';
import {
  announced,
  lessonDice,
  lessonMatch,
  lessonStart,
  LESSONS,
  pickAllows,
  pickDone,
  stepDue,
  STEPS,
  TUTOR,
  TUTOR_GOAL,
  TUTOR_WORDS,
} from '../lib/diceGame/tutorial';
import { VOICE_TONES } from '../lib/diceGame/voiceLines';
import { toDiceVoices } from '../lib/diceGame/voices';

// --- the words ---

assert.equal(TUTOR_WORDS.steps.length, STEPS.length, 'one line per step');
assert.equal(TUTOR_WORDS.lessons.length, LESSONS.length);
TUTOR_WORDS.steps.forEach(({ text, slip, tone }, i) => {
  const at = `tutorialLines.json, step ${i + 1}`;
  assert.ok(text?.trim(), `${at}: missing text`);
  const acts = ['roll', 'pick', 'bank'].includes(STEPS[i].do);
  assert.equal(!!slip?.trim(), acts, `${at}: slip only where the player acts`);
  assert.ok(!tone || VOICE_TONES.includes(tone), `${at}: unknown tone`);
});

// --- the recordings ---

assert.deepEqual(
  toDiceVoices({ 'velho-osric': ['tutorial-01.mp3', 'tutorial-24.wav'] }),
  {
    'velho-osric': {
      lines: {},
      tutorial: {
        1: '/taverna/audio/vozes/velho-osric/tutorial-01.mp3',
        24: '/taverna/audio/vozes/velho-osric/tutorial-24.wav',
      },
    },
  }
);

// --- the match ---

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

const run = async (from: number) => {
  const timers: (() => void)[] = [];
  const queue = lessonDice(from);
  const controller = createController({
    director,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => {
      const value = queue.shift();
      assert.ok(value, 'the script ran out of dice');
      return value;
    },
    random: () => 0.5,
  });
  const tick = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    timers.shift()?.();
  };

  let at = lessonStart(from);
  // As in the screen: Osric's announcement moves on from the watching step.
  controller.subscribe(() => {
    if (announced(controller.getSnapshot()) && STEPS[at].do === 'auto') at++;
  });
  controller.sit(TUTOR);
  controller.load(lessonMatch(from));

  for (let guard = 0; guard < 2000 && STEPS[at].do !== 'end'; guard++) {
    const step = STEPS[at];
    const snapshot = controller.getSnapshot();
    if (step.do === 'auto' || !stepDue(step.do, snapshot)) {
      await tick();
      continue;
    }
    const where = `step ${at + 1}`;
    if (step.do === 'next') {
      // Lines 9 and 18 describe Osric's play; 15 and 16 the lost turn.
      const note = snapshot.note ?? '';
      if (at === 8) assert.match(note, /trinca de 6: 600/i, where);
      if (at === 17) assert.match(note, /1 a 5: 500/i, where);
      if (at === 14) assert.equal(snapshot.match.phase, 'bust', where);
      at++;
      // The table stays put while the next line also waits for "Continuar".
      if (STEPS[at].do !== 'next') await tick();
      continue;
    }
    if (step.do === 'roll') {
      assert.ok(controller.roll(), `${where}: the roll is refused`);
      at++;
      await tick();
    } else if (step.do === 'bank') {
      assert.ok(canBank(snapshot.match), `${where}: nothing to bank`);
      assert.ok(controller.bank(), where);
      at++;
      await tick();
    } else {
      const pick = step.pick!;
      // Takes back what is too much, then adds what is missing.
      for (const id of [...snapshot.match.selected]) {
        const now = controller.getSnapshot().match;
        if (pickAllows(pick, now, id)) controller.toggle(id);
      }
      for (const die of feltDice(snapshot.match)) {
        const now = controller.getSnapshot().match;
        if (now.selected.includes(die.id)) continue;
        if (pickAllows(pick, now, die.id)) controller.toggle(die.id);
      }
      const { match } = controller.getSnapshot();
      assert.ok(pickDone(pick, match), `${where}: dice not on the felt`);
      // Only line 3 asks for a die that scores nothing.
      const values = match.selected.map((id) => match.dice[id].value);
      assert.equal(scoreAll(values) === null, at === 2, `${where}: scoring`);
      at++;
    }
  }

  for (let i = 0; i < 20; i++) await tick();
  const { match, bill } = controller.getSnapshot();
  assert.equal(STEPS[at].do, 'end', `lesson ${from + 1}: stuck at ${at + 1}`);
  assert.ok(bill && match.winner === 'you');
  assert.equal(match.score.you, TUTOR_GOAL);
  assert.equal(match.score.opp, 1100);
  assert.equal(queue.length, 0, 'dice left over');
};

const main = async () => {
  // Each lesson can be the one repeated.
  for (let lesson = 0; lesson < LESSONS.length; lesson++) await run(lesson);
  console.log('diceGameTutorial ok');
};

void main();
