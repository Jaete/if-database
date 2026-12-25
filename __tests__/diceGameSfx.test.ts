import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDiceSfx } from '../lib/diceGame/sfxFiles';

assert.deepEqual(toDiceSfx(['.gitkeep']), {});
assert.deepEqual(toDiceSfx(['sino.mp3', 'bater-mesa.mp3', 'outro.mp3']), {
  'bater-mesa': '/taverna/audio/sfx/dados/bater-mesa.mp3',
  sino: '/taverna/audio/sfx/dados/sino.mp3',
});
readFileSync('public/taverna/audio/sfx/dados/.gitkeep');
console.log('diceGameSfx ok');
