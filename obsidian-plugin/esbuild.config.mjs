import { copyFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildOptions } from './build-options.mjs';

await build({ ...buildOptions, outfile: 'release/main.js' });
await copyFile(
  new URL('manifest.json', import.meta.url),
  new URL('release/manifest.json', import.meta.url)
);
