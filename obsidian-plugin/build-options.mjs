import { fileURLToPath } from 'node:url';

/** Shared by the build and by the test that checks `release/` is current. */
export const buildOptions = {
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'cjs',
  target: 'es2021',
  platform: 'browser',
  external: ['obsidian', 'electron'],
  charset: 'utf8',
  logLevel: 'warning',
};
