/** `release/` is committed and served by the app: it must match the source. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildOptions } from '../build-options.mjs';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const result = await build({
  ...buildOptions,
  outfile: 'release/main.js',
  write: false,
});
assert.equal(
  await read('../release/main.js'),
  result.outputFiles[0].text,
  'release/main.js desatualizado: rode "npm run build"'
);
assert.equal(
  await read('../release/manifest.json'),
  await read('../manifest.json')
);
console.log('  ok  release/ em dia');
