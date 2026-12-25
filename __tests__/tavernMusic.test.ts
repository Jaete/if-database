import assert from 'node:assert/strict';
import {
  createTavernMusic,
  musicEnabled,
  toMusicTracks,
  type IMusicElement,
} from '../lib/tavernMusic';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const setup = (stored: string | null = null) => {
  const elements = new Map<string, IMusicElement & { paused: boolean }>();
  let pref = stored;
  const player = createTavernMusic(
    (url) => {
      const element = {
        loop: false,
        volume: 1,
        currentTime: 0,
        paused: true,
        onerror: null as unknown,
        play: () => {
          element.paused = false;
          return Promise.resolve();
        },
        pause: () => {
          element.paused = true;
        },
        removeAttribute: () => {},
        load: () => {},
      };
      elements.set(url.split('/').pop()!, element);
      return element;
    },
    { get: () => pref, set: (value) => (pref = value) }
  );
  const sounding = () =>
    [...elements].filter(([, e]) => !e.paused).map(([name]) => name);
  return { player, elements, sounding, pref: () => pref };
};

const ALL = toMusicTracks([
  'musica-cartas.mp3',
  'musica-dados.mp3',
  'musica-taverna.mp3',
]);

test('only files on disk get a URL', () => {
  assert.deepEqual(toMusicTracks(['musica-cartas.mp3', '.gitkeep']), {
    taverna: null,
    cartas: '/taverna/audio/musica-cartas.mp3',
    dados: null,
  });
});

test('music stays on until switched off', () => {
  assert.equal(musicEnabled(null), true);
  assert.equal(musicEnabled('off'), false);
});

test('waits for a gesture, then plays one track at a time', () => {
  const { player, elements, sounding } = setup();
  player.open(ALL);
  assert.deepEqual(sounding(), []);
  player.unlock();
  assert.deepEqual(sounding(), ['musica-taverna.mp3']);
  player.setMatch('dados');
  assert.deepEqual(sounding(), ['musica-dados.mp3']);
  elements.get('musica-dados.mp3')!.currentTime = 30;
  player.setMatch(null);
  assert.deepEqual(sounding(), ['musica-taverna.mp3']);
  player.setMatch('dados');
  assert.equal(elements.get('musica-dados.mp3')!.currentTime, 0);
  player.close();
  assert.deepEqual(sounding(), []);
});

test('a match without its file silences the room', () => {
  const { player, sounding } = setup();
  player.open(toMusicTracks(['musica-taverna.mp3']), true);
  player.setMatch('cartas');
  assert.deepEqual(sounding(), []);
  assert.equal(player.getState().available, false);
  player.setMatch(null);
  assert.deepEqual(sounding(), ['musica-taverna.mp3']);
});

test('the switch is one saved preference', () => {
  const { player, sounding, pref } = setup('off');
  player.open(ALL, true);
  assert.deepEqual(sounding(), []);
  player.toggle();
  assert.equal(pref(), 'on');
  assert.deepEqual(sounding(), ['musica-taverna.mp3']);
  player.toggle();
  player.setMatch('cartas');
  assert.equal(pref(), 'off');
  assert.deepEqual(sounding(), []);
});

test('the first click on the closed box opens it', () => {
  const { player, pref } = setup();
  player.open(ALL);
  player.toggle();
  assert.equal(pref(), 'on');
  assert.equal(player.getState().playing, true);
});
