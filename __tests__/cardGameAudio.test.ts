import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  musicEnabled,
  SFX_FALLBACK,
  sfxFor,
  toAudioManifest,
} from '../lib/cardGame/audio';
import type { TEvent } from '../lib/cardGame/types';
import { SOUNDS } from '../lib/sheetSounds';

const test = (name: string, fn: () => void) => {
  fn();
  console.log(`ok - ${name}`);
};

const event = (data: object) => data as TEvent;

test('every effect file has a stand-in that exists', () => {
  const known = new Set<string>(SOUNDS.map(([id]) => id));
  assert.equal(Object.keys(SFX_FALLBACK).length, 14);
  for (const id of Object.values(SFX_FALLBACK)) assert.ok(known.has(id), id);
});

test('events map to the listed file names', () => {
  const simple: [string, string | null][] = [
    ['cardDrawn', 'comprar'],
    ['mulliganTaken', 'descartar'],
    ['cardDiscarded', 'descartar'],
    ['resourcePlayed', 'mana'],
    ['cardCast', 'carta'],
    ['creatureEntered', 'criatura'],
    ['attackersDeclared', 'ataque'],
    ['blockersDeclared', 'bloqueio'],
    ['damageDealt', 'dano'],
    ['healed', 'cura'],
    ['buffed', 'cura'],
    ['creatureDied', 'morte'],
    ['turnEnded', 'fim-turno'],
  ];
  for (const [type, name] of simple) {
    assert.equal(sfxFor(event({ type }), 'p1'), name, type);
  }
});

test('turn and result effects depend on who the human is', () => {
  const turn = (player: string) =>
    sfxFor(event({ type: 'turnStarted', player }), 'p1');
  const end = (winner: string) =>
    sfxFor(event({ type: 'matchEnded', winner }), 'p1');
  assert.equal(turn('p1'), 'sua-vez');
  assert.equal(turn('p2'), null);
  assert.equal(end('p1'), 'vitoria');
  assert.equal(end('p2'), 'derrota');
  assert.equal(end('draw'), 'derrota');
});

test('only files on disk get a URL', () => {
  assert.deepEqual(toAudioManifest(['.gitkeep'], ['.gitkeep']), {
    music: null,
    sfx: {},
  });
  assert.deepEqual(
    toAudioManifest(['musica.mp3'], ['dano.mp3', 'outro.mp3', 'cura.wav']),
    {
      music: '/taverna/audio/musica.mp3',
      sfx: { dano: '/taverna/audio/sfx/dano.mp3' },
    }
  );
});

test('music stays on until switched off', () => {
  assert.equal(musicEnabled(null), true);
  assert.equal(musicEnabled('on'), true);
  assert.equal(musicEnabled('off'), false);
});

test('both audio folders are kept in git', () => {
  readFileSync('public/taverna/audio/.gitkeep');
  readFileSync('public/taverna/audio/sfx/.gitkeep');
});
