import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createController, type IDirector } from '../lib/diceGame/controller';
import { feltDice } from '../lib/diceGame/engine';
import { botPick } from '../lib/diceGame/rules';
import {
  asideMoments,
  BALLOON_TAIL,
  bankMoments,
  createVoiceDirector,
  readingTime,
  riskMoment,
  STUCK_MARGIN,
  toDiceVoices,
  type TVoiceCue,
  type TVoiceMoment,
} from '../lib/diceGame/voices';
import {
  getVoicePref,
  setVoicePref,
  subscribeVoicePref,
} from '../lib/diceGame/voicePref';

const base = '/taverna/audio/vozes/brunna';

assert.deepEqual(toDiceVoices({ brunna: ['.gitkeep'] }), {});
assert.deepEqual(toDiceVoices({ 'a b': ['soco.mp3'] }), {});
assert.deepEqual(
  toDiceVoices({
    brunna: [
      'sentar-2.mp3',
      'sentar-1.mp3',
      'sentar-1.wav',
      'sentar-7.mp3',
      'jogada-alta-6.wav',
      'soco.mp3',
    ],
  }),
  {
    brunna: {
      lines: {
        'jogada-alta': { 6: `${base}/jogada-alta-6.wav` },
        sentar: { 1: `${base}/sentar-1.wav`, 2: `${base}/sentar-2.mp3` },
      },
      punch: `${base}/soco.mp3`,
    },
  }
);
// Zero padded numbers are the same takes.
assert.deepEqual(
  toDiceVoices({ brunna: ['sentar-01.mp3', 'sentar-02.wav', 'sentar-3.mp3'] })
    .brunna.lines.sentar,
  {
    1: `${base}/sentar-01.mp3`,
    2: `${base}/sentar-02.wav`,
    3: `${base}/sentar-3.mp3`,
  }
);
readFileSync('public/taverna/audio/vozes/brunna-punho-de-ferro/.gitkeep');

const pick = (points: number, key: 's1' | 'r16') => ({
  points,
  groups: [{ key }],
});
assert.deepEqual(asideMoments('opp', pick(100, 's1'), 3), []);
assert.deepEqual(asideMoments('opp', pick(1500, 'r16'), 0), [
  'seis',
  'jogada-alta',
  'sequencia',
]);
assert.deepEqual(asideMoments('you', pick(500, 'r16'), 1), [
  'voce-jogada-alta',
]);
assert.deepEqual(bankMoments('opp', 300, 2900, 4000), ['guardar']);
assert.deepEqual(bankMoments('opp', 1000, 3000, 4000), [
  'guardar',
  'jogada-alta',
  'quase-ganhando',
]);
assert.deepEqual(bankMoments('you', 950, 3900, 4000), []);

// What is heard.
let heard: string[] = [];
let stopped: string[] = [];
let finish = () => {};
let roll = 0;
const shown: string[] = [];
const waiting: { ms: number; done: () => void }[] = [];
const elapse = () => waiting.shift()?.done();
const director = createVoiceDirector(
  {
    line: (url, onEnd) => {
      heard.push(url);
      finish = onEnd;
      return { ms: 2000, stop: () => void stopped.push(url) };
    },
    effect: (url) => {
      heard.push(url);
      return () => {};
    },
    balloon: (text) => {
      shown.push(text);
      return () => void shown.splice(shown.indexOf(text), 1);
    },
    wait: (ms, done) => {
      const timer = { ms, done };
      waiting.push(timer);
      return () => {
        const at = waiting.indexOf(timer);
        if (at >= 0) waiting.splice(at, 1);
      };
    },
  },
  () => roll
);

director.cue({ type: 'say', moments: ['sentar'] });
director.cue({ type: 'turn', side: 'opp' });
assert.deepEqual(heard, [], 'a silent opponent');

director.seat({
  lines: {
    sentar: { 1: 's1', 2: 's2' },
    estouro: { 1: 'e1' },
    guardar: { 1: 'g1' },
    'quase-ganhando': { 1: 'q1' },
    vitoria: { 1: 'v1' },
  },
  punch: 'soco',
});
director.cue({ type: 'turn', side: 'you' });
director.cue({ type: 'turn', side: 'opp' });
assert.deepEqual(heard, ['soco']);

heard = [];
director.cue({ type: 'say', moments: ['sentar'] });
director.cue({ type: 'say', moments: ['estouro'] });
assert.deepEqual(heard, ['s1'], 'never two lines at once');
finish();
director.cue({ type: 'say', moments: ['sentar'] });
assert.deepEqual(heard, ['s1', 's2'], 'not the last take again');
director.cue({ type: 'say', moments: ['vitoria'] });
assert.deepEqual([stopped, heard.at(-1)], [[], 's2'], 'nothing is cut');
finish();
assert.equal(heard.at(-1), 'v1', 'the end of the match waits its turn');
finish();

heard = [];
director.cue({ type: 'say', moments: ['guardar', 'quase-ganhando'] });
finish();
director.cue({ type: 'say', moments: ['guardar', 'quase-ganhando'] });
finish();
assert.deepEqual(heard, ['q1', 'g1'], 'the important one, once a match');

heard = [];
roll = 0.9;
director.cue({ type: 'say', moments: ['guardar'] });
assert.deepEqual(heard, [], 'only sometimes');
director.cue({ type: 'reset' });
roll = 0;
director.cue({ type: 'say', moments: ['quase-ganhando'] });
assert.deepEqual(heard, ['q1'], 'a new match forgets');
stopped = [];
director.seat(undefined);
assert.deepEqual(stopped, ['q1'], 'leaving the chair stops the line');

// Balloons: the take picks text and recording together.
const written = (text: string) => ({ text });
director.seat(
  { lines: { sentar: { 2: 'a2', 4: 'a4' } } },
  { sentar: [written('um'), written('dois'), written('três')] }
);
/** Says it again with a die that lands on the n-th of the takes left. */
const sit = (random: number) => {
  heard = [];
  roll = random;
  director.cue({ type: 'say', moments: ['sentar'] });
};
sit(0.3); // of 1, 2, 3, 4
assert.deepEqual([heard, shown], [['a2'], ['dois']]);
finish();
assert.deepEqual(shown, ['dois'], 'stays a little after the sound');
assert.equal(waiting[0].ms, BALLOON_TAIL);
elapse();
assert.deepEqual(shown, []);
sit(0.99); // of 1, 3, 4
assert.deepEqual([heard, shown], [['a4'], []], 'a recording, no text');
finish();
assert.equal(waiting.length, 0, 'no text, no tail');
sit(0); // of 1, 2, 3
assert.deepEqual([heard, shown], [[], ['um']], 'a text, no recording');
assert.equal(waiting[0].ms, readingTime('um'));
sit(0);
assert.deepEqual(shown, ['um'], 'a silent balloon is not talked over');
elapse();
assert.deepEqual(shown, []);
sit(0.3); // of 2, 3, 4
assert.deepEqual([heard, shown], [['a2'], ['dois']]);
director.mute();
assert.equal(shown.length, 1, 'muting keeps the balloon');
director.cue({ type: 'reset' });
assert.deepEqual([shown, waiting], [[], []], 'leaving takes it down');
assert.equal(readingTime(''), 1800);

// The voice switch cuts the line, not the throw effect; the balloon stays.
let punched = true;
const balloons = new Set<string>();
const cutLines: string[] = [];
const timers: { ms: number; done: () => void }[] = [];
const quiet = createVoiceDirector({
  line: (url) => ({ ms: 2000, stop: () => void cutLines.push(url) }),
  effect: () => () => {
    punched = false;
  },
  balloon: (text) => {
    balloons.add(text);
    return () => void balloons.delete(text);
  },
  wait: (ms, done) => {
    const timer = { ms, done };
    timers.push(timer);
    return () => void timers.splice(timers.indexOf(timer), 1);
  },
});
quiet.seat(
  { lines: { sentar: { 1: 'a1' } }, punch: 'soco' },
  { sentar: [written('um')] }
);
quiet.cue({ type: 'turn', side: 'opp' });
quiet.cue({ type: 'say', moments: ['sentar'] });
quiet.muteLines();
assert.deepEqual([cutLines, [...balloons], punched], [['a1'], ['um'], true]);
assert.deepEqual(
  timers.map((timer) => timer.ms),
  [readingTime('um')]
);
timers[0].done();
assert.equal(balloons.size, 0);

// On unless turned off.
let told = 0;
const unsubscribe = subscribeVoicePref(() => told++);
assert.equal(getVoicePref(), true);
setVoicePref(false);
assert.deepEqual([getVoicePref(), told], [false, 1]);
setVoicePref(true);
unsubscribe();
assert.equal(readingTime('x'.repeat(200)), 5000);

// A sound that never reports its end does not silence the rest of the match.
director.seat(
  { lines: { sentar: { 1: 'a1' }, estouro: { 1: 'b1' } } },
  { sentar: [written('um')], estouro: [written('dois')] }
);
heard = [];
stopped = [];
roll = 0;
director.cue({ type: 'say', moments: ['sentar'] });
director.cue({ type: 'say', moments: ['estouro'] });
assert.deepEqual(heard, ['a1']);
assert.equal(waiting[0].ms, 2000 + STUCK_MARGIN);
elapse();
assert.deepEqual([shown, stopped], [[], ['a1']]);
director.cue({ type: 'say', moments: ['estouro'] });
assert.deepEqual([heard, shown], [['a1', 'b1'], ['dois']]);
director.cue({ type: 'reset' });

// Few dice with more than 300 to lose; a tie counts as ahead.
const even = { you: 0, opp: 0 };
const trailing = { you: 0, opp: 500 };
assert.equal(riskMoment('you', 300, 1, even), null);
assert.equal(riskMoment('you', 350, 2, even), null);
assert.equal(riskMoment('you', 350, 0, even), null);
assert.equal(riskMoment('you', 350, 1, even), 'voce-um-dado-ganhando');
assert.equal(riskMoment('you', 350, 1, trailing), 'voce-um-dado-perdendo');
assert.equal(riskMoment('opp', 350, 2, even), 'um-dado-ganhando');
assert.equal(
  riskMoment('opp', 350, 1, { you: 100, opp: 0 }),
  'um-dado-perdendo'
);
assert.equal(riskMoment('opp', 350, 3, even), null);

// Who waits for whom, and who is dropped.
director.seat({
  lines: {
    arriscar: { 1: 'arriscar' },
    'um-dado-ganhando': { 1: 'risco' },
    'um-dado-acertou': { 1: 'acertou' },
    estouro: { 1: 'estouro' },
    'jogada-alta': { 1: 'alta' },
    seis: { 1: 'seis' },
    chacoalhando: { 1: 'chacoalha' },
    vitoria: { 1: 'vitoria' },
  },
});
roll = 0;
const sequence = (...moments: TVoiceMoment[]) => {
  director.cue({ type: 'reset' });
  heard = [];
  for (const moment of moments) {
    director.cue({ type: 'say', moments: [moment] });
  }
  // Lets every line end, so what was waiting is heard too.
  for (let count = 0; count < heard.length; ) {
    count = heard.length;
    finish();
  }
  return heard;
};
assert.deepEqual(sequence('arriscar', 'um-dado-ganhando'), [
  'arriscar',
  'risco',
]);
assert.deepEqual(sequence('um-dado-ganhando', 'chacoalhando', 'jogada-alta'), [
  'risco',
]);
assert.deepEqual(sequence('chacoalhando', 'um-dado-acertou', 'seis'), [
  'chacoalha',
  'acertou',
]);
assert.deepEqual(sequence('um-dado-ganhando', 'um-dado-acertou'), [
  'risco',
  'acertou',
]);
assert.deepEqual(sequence('um-dado-ganhando', 'estouro'), ['risco', 'estouro']);
assert.deepEqual(
  sequence('um-dado-acertou', 'um-dado-ganhando', 'estouro', 'vitoria'),
  ['acertou', 'vitoria']
);
director.cue({ type: 'reset' });
heard = [];
for (let i = 0; i < 2; i++) {
  director.cue({ type: 'say', moments: ['chacoalhando'] });
  finish();
}
assert.deepEqual(heard, ['chacoalha'], 'shaking is mentioned once a turn');
director.cue({ type: 'reset' });
heard = [];
roll = 0.5;
director.cue({ type: 'say', moments: ['chacoalhando'] });
assert.deepEqual(heard, [], 'and only now and then');
director.cue({ type: 'say', moments: ['um-dado-ganhando'] });
assert.deepEqual(heard, ['risco'], 'the dare is never left to chance');
director.cue({ type: 'reset' });

// The two cases from the table: nothing is cut, each line with its balloon.
const tableLines = {
  lines: {
    'jogada-alta': { 1: 'alta' },
    'um-dado-ganhando': { 1: 'risco' },
    'voce-um-dado-ganhando': { 1: 'doido' },
    'voce-um-dado-acertou': { 1: 'acertou' },
    seis: { 1: 'seis' },
    estouro: { 1: 'estouro' },
    arriscar: { 1: 'arriscar' },
    vitoria: { 1: 'vitoria' },
  },
};
const tableTexts = {
  'jogada-alta': [written('Alta!')],
  'voce-um-dado-ganhando': [written('Doido?')],
  'voce-um-dado-acertou': [written('Acertou!')],
  seis: [written('Seis!')],
  vitoria: [written('Venci!')],
};
director.seat(tableLines, tableTexts);
roll = 0;
const tell = (moment: TVoiceMoment) =>
  director.cue({ type: 'say', moments: [moment] });
/** The recording ends, then the balloon's tail. */
const over = () => {
  finish();
  elapse();
};
for (const [first, then, texts] of [
  ['jogada-alta', 'vitoria', ['Alta!', 'Venci!']],
  ['voce-um-dado-ganhando', 'voce-um-dado-acertou', ['Doido?', 'Acertou!']],
] as const) {
  director.cue({ type: 'reset' });
  heard = [];
  stopped = [];
  tell(first);
  tell(then);
  tell('arriscar');
  assert.deepEqual([heard.length, shown, stopped], [1, [texts[0]], []]);
  over();
  assert.deepEqual([heard.length, shown], [2, [texts[1]]]);
  over();
  assert.deepEqual([heard.length, shown, waiting], [2, [], []]);
}

// Leaving, a rematch or another opponent drop what was waiting.
for (const leave of [
  () => director.cue({ type: 'reset' }),
  () => director.hush(),
  () => director.seat(undefined),
]) {
  director.seat(tableLines, tableTexts);
  director.cue({ type: 'reset' });
  heard = [];
  stopped = [];
  tell('jogada-alta');
  tell('vitoria');
  leave();
  assert.deepEqual(
    [heard, stopped, shown, waiting],
    [['alta'], ['alta'], [], []]
  );
}

// A dare still waiting when the dice land is never said.
director.seat(tableLines, tableTexts);
director.cue({ type: 'reset' });
heard = [];
tell('jogada-alta');
tell('um-dado-ganhando');
director.cue({ type: 'thrown' });
over();
assert.deepEqual(heard, ['alta']);

// Voice off: the sound stops, the balloons still come one after the other.
director.cue({ type: 'reset' });
tell('jogada-alta');
tell('vitoria');
director.muteLines();
assert.deepEqual(shown, ['Alta!']);
elapse();
assert.deepEqual(shown, ['Venci!']);
director.cue({ type: 'reset' });

// A sound that never ends does not hold the line behind it.
heard = [];
tell('jogada-alta');
tell('vitoria');
elapse();
assert.deepEqual([heard, shown], [['alta', 'vitoria'], ['Venci!']]);
director.cue({ type: 'reset' });

// The six dice are always remarked, over the lesser talk.
director.seat({
  lines: {
    chacoalhando: { 1: 'chacoalha' },
    arriscar: { 1: 'arriscar' },
    'um-dado-ganhando': { 1: 'risco' },
    seis: { 1: 'seis' },
    'voce-seis': { 1: 'voce-seis' },
    vitoria: { 1: 'vitoria' },
  },
});
roll = 0;
for (const before of [
  'chacoalhando',
  'arriscar',
  'um-dado-ganhando',
] as const) {
  for (const six of ['seis', 'voce-seis'] as const) {
    assert.equal(sequence(before, six).at(-1), six, `${six} after ${before}`);
  }
}
assert.deepEqual(sequence('seis', 'vitoria'), ['seis', 'vitoria']);

// Busting all six dice: its own line over any lesser one, else the usual.
director.seat({
  lines: {
    'voce-seis': { 1: 'voce-seis' },
    'voce-estouro': { 1: 'estouro' },
    'voce-estouro-seis': { 1: 'benzer' },
  },
});
const sixBust: TVoiceMoment[] = ['voce-estouro-seis', 'voce-estouro'];
director.cue({ type: 'reset' });
heard = [];
director.cue({ type: 'say', moments: ['voce-seis'] });
director.cue({ type: 'say', moments: sixBust });
finish();
assert.deepEqual(heard, ['voce-seis', 'benzer']);
director.seat({ lines: { 'voce-estouro': { 1: 'estouro' } } });
heard = [];
director.cue({ type: 'say', moments: sixBust });
assert.deepEqual(heard, ['estouro']);

// The opponent's own six-dice bust mirrors it.
director.seat({
  lines: {
    seis: { 1: 'seis' },
    estouro: { 1: 'estouro' },
    'estouro-seis': { 1: 'seis-dados' },
  },
});
const herSixBust: TVoiceMoment[] = ['estouro-seis', 'estouro'];
director.cue({ type: 'reset' });
heard = [];
director.cue({ type: 'say', moments: ['seis'] });
director.cue({ type: 'say', moments: herSixBust });
finish();
assert.deepEqual(heard, ['seis', 'seis-dados']);
director.seat({ lines: { estouro: { 1: 'estouro' } } });
heard = [];
director.cue({ type: 'say', moments: herSixBust });
assert.deepEqual(heard, ['estouro']);
director.cue({ type: 'reset' });

// Only the shaking line that is heard is waited for.
const gate = async () => {
  let audible = true;
  let ended = () => {};
  const clocks: (() => void)[] = [];
  const talker = createVoiceDirector(
    {
      line: (_, onEnd) => {
        ended = onEnd;
        return audible ? { ms: 2000, stop: () => {} } : null;
      },
      effect: () => null,
      balloon: () => () => {},
      wait: (_, done) => {
        clocks.push(done);
        return () => void clocks.splice(clocks.indexOf(done), 1);
      },
    },
    () => 0
  );
  talker.seat(
    { lines: { chacoalhando: { 1: 'c' }, sentar: { 1: 's' } } },
    { chacoalhando: [written('um')] }
  );
  const shaking = () => {
    talker.cue({ type: 'reset' });
    return talker.cue({ type: 'say', moments: ['chacoalhando'] });
  };
  assert.equal(talker.cue({ type: 'say', moments: ['sentar'] }), undefined);
  audible = false;
  assert.equal(shaking(), undefined, 'muted or no file: no wait');
  audible = true;
  for (const release of [
    () => ended(),
    () => clocks.at(-1)!(), // the sound never reports its end
    () => talker.muteLines(),
    () => talker.cue({ type: 'reset' }),
  ]) {
    let released = false;
    void shaking()!.then(() => (released = true));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(released, false);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(released, true);
  }
};

// The table reports what happens.
const done = () => Promise.resolve();
const table: IDirector = {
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

const run = (controller: ReturnType<typeof createController>) => {
  const timers: (() => void)[] = [];
  return {
    timers,
    settle: async (steps: number) => {
      for (let i = 0; i < steps; i++) {
        await new Promise((resolve) => setImmediate(resolve));
        timers.shift()?.();
      }
    },
    controller,
  };
};

/** The human goes down to one die and it scores. */
const yourLastDie = async () => {
  const said: string[] = [];
  let at = 0;
  // Five ones, then the die that scores.
  const faces = [1, 1, 1, 1, 1, 2, 5];
  const controller = createController({
    director: table,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => faces[at++] ?? 2,
    voice: (cue) => {
      if (cue.type === 'say') said.push(...cue.moments);
    },
  });
  const { timers, settle } = run(controller);
  controller.start(20000);
  controller.roll();
  await settle(10);
  for (const id of [0, 1, 2, 3, 4]) controller.toggle(id);
  controller.roll();
  await settle(2);
  // Five ones are a big play, but the dare is what gets said.
  assert.deepEqual(said, [
    'sentar',
    'voce-um-dado-ganhando',
    'voce-um-dado-acertou',
  ]);
  controller.dispose();
};

/** The dice leave her cup only after the shaking line. */
const herShake = async () => {
  let end = () => {};
  let poured = 0;
  const controller = createController({
    director: { ...table, pour: async () => void poured++ },
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => 1,
    voice: (cue) =>
      cue.type === 'say' && cue.moments.includes('chacoalhando')
        ? new Promise<void>((done) => (end = done))
        : undefined,
  });
  const { timers, settle } = run(controller);
  controller.start(4000, 'opp');
  await settle(5);
  assert.equal(poured, 0);
  end();
  await settle(1);
  assert.equal(poured, 1);
  controller.dispose();
};

/** Six dice scoring, at once or over two throws, by either side. */
const allSix = async (first: 'you' | 'opp', faces: number[]) => {
  const said: string[] = [];
  let at = 0;
  const controller = createController({
    director: table,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => faces[at++] ?? 2,
    voice: (cue) => {
      if (cue.type === 'say') said.push(...cue.moments);
    },
  });
  const { timers, settle } = run(controller);
  controller.start(20000, first);
  if (first === 'you') {
    controller.roll();
    await settle(10);
    const felt = () => feltDice(controller.getSnapshot().match);
    const scoring = () => felt().filter((d) => d.value === 1);
    const ids = scoring().map((d) => d.id);
    ids.forEach((id) => controller.toggle(id));
    if (ids.length < 6) {
      controller.roll();
      await settle(10);
      scoring().forEach((d) => controller.toggle(d.id));
    }
    // Picking a die again does not repeat the remark.
    const again = felt()[0].id;
    controller.toggle(again);
    controller.toggle(again);
  } else await settle(40);
  controller.dispose();
  return said.filter((m) => m === 'seis' || m === 'voce-seis');
};

/** What is said when a throw busts, by the number of dice thrown. */
const bustTalk = async (
  faces: number[],
  aside: boolean,
  side: 'you' | 'opp' = 'you'
) => {
  const said: TVoiceMoment[][] = [];
  let at = 0;
  const controller = createController({
    director: table,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => faces[at++] ?? 2,
    voice: (cue) => {
      if (cue.type === 'say') said.push(cue.moments);
    },
  });
  const { timers, settle } = run(controller);
  controller.start(20000, side);
  if (side === 'you') controller.roll();
  await settle(10);
  if (aside) {
    const felt = feltDice(controller.getSnapshot().match);
    controller.toggle(felt.find((d) => d.value === 1)!.id);
    controller.roll();
    await settle(10);
  }
  controller.dispose();
  return said.find((moments) =>
    moments.includes(side === 'you' ? 'voce-estouro' : 'estouro')
  );
};

/** Many matches of a daring opponent. */
const herDares = async () => {
  const said: string[] = [];
  let at = 0;
  let seed = 7;
  const controller = createController({
    director: table,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => ((seed = (seed * 48271) % 2147483647), (seed % 6) + 1),
    style: 'arrojado',
    voice: (cue) => {
      if (cue.type === 'say') said.push(...cue.moments);
    },
  });
  const { timers, settle } = run(controller);
  controller.sit({ ...controller.getSnapshot().foe, style: 'arrojado' });
  controller.start(4000, 'opp');
  while (at++ < 20000) {
    const { busy, match, bill } = controller.getSnapshot();
    if (bill) controller.rematch();
    if (!busy && match.phase === 'ready' && match.active === 'you') {
      controller.roll();
    } else if (!busy && match.phase === 'choose') {
      // The human keeps what the bot would, and banks.
      const felt = feltDice(match);
      const pick = botPick(
        felt.map((d) => d.value),
        match.turn
      )!;
      pick.indexes.forEach((i) => controller.toggle(felt[i].id));
      controller.bank();
    }
    await settle(1);
  }
  const dare = (m: string) => /^um-dado-(ganhando|perdendo)$/.test(m);
  assert.ok(said.some(dare), 'she dares');
  assert.ok(said.includes('um-dado-acertou'), 'and sometimes hits');
  said.forEach((moment, i) => {
    if (dare(moment)) assert.notEqual(said[i - 1], 'arriscar');
    if (moment === 'um-dado-acertou') assert.notEqual(said[i + 1], 'seis');
  });
  controller.dispose();
};

const main = async () => {
  const cues: TVoiceCue[] = [];
  const timers: (() => void)[] = [];
  let at = 0;
  const faces = [2, 3, 4, 6, 2, 3];
  const controller = createController({
    director: table,
    clock: {
      now: () => 0,
      setTimeout: (fn) => timers.push(fn),
      clearTimeout: () => {},
    },
    rollDie: () => faces[at++ % 6],
    voice: (cue) => {
      cues.push(cue);
    },
  });
  controller.start(4000, 'opp');
  for (let i = 0; i < 4; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    timers.shift()?.();
  }
  assert.deepEqual(cues.slice(0, 4), [
    { type: 'reset' },
    { type: 'say', moments: ['sentar'] },
    { type: 'turn', side: 'opp' },
    { type: 'say', moments: ['chacoalhando'] },
  ]);
  assert.deepEqual(cues[4], { type: 'thrown' });
  assert.deepEqual(cues[5], {
    type: 'say',
    moments: ['estouro-seis', 'estouro'],
  });
  controller.dispose();
  assert.deepEqual(cues.at(-1), { type: 'reset' });

  await gate();
  await herShake();
  assert.deepEqual(await allSix('you', [1, 1, 1, 1, 1, 1]), ['voce-seis']);
  assert.deepEqual(await allSix('you', [1, 1, 1, 2, 3, 4, 1, 1, 1]), [
    'voce-seis',
  ]);
  assert.equal((await allSix('opp', [1, 1, 1, 1, 1, 1]))[0], 'seis');
  assert.deepEqual(await bustTalk([2, 2, 3, 3, 4, 6], false), [
    'voce-estouro-seis',
    'voce-estouro',
  ]);
  assert.deepEqual(await bustTalk([1, 2, 2, 3, 4, 6, 2, 2, 3, 4, 6], true), [
    'voce-estouro',
  ]);
  assert.deepEqual(await bustTalk([2, 2, 3, 3, 4, 6], false, 'opp'), [
    'estouro-seis',
    'estouro',
  ]);
  // She sets a one aside and busts with the five left.
  assert.deepEqual(
    await bustTalk([1, 2, 2, 3, 4, 6, 2, 2, 3, 4, 6], false, 'opp'),
    ['estouro']
  );
  await yourLastDie();
  await herDares();

  console.log('diceGameVoices ok');
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
