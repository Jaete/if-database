import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import * as sass from 'sass';

// Compares the app's theme palette (styles/config/_colors.scss) against the
// forum's --if-* tokens (.forum-frontend/css-base.css). Read-only.
// Usage: npm run check:forum-tokens (exit 1 on divergence).

type Theme = 'dark' | 'light';

const root = path.resolve(__dirname, '..');
const forumCssPath = path.join(root, '.forum-frontend', 'css-base.css');

// [forum token, app theme-map key]
const PAIRS: [string, string][] = [
  ['bg', 'bg'],
  ['surface', 'surface'],
  ['raised', 'surface-raised'],
  ['elevated', 'surface-elevated'],
  ['float', 'surface-float'],
  ['text', 'text'],
  ['muted', 'text-muted'],
  ['subtle', 'text-subtle'],
  ['on-accent', 'text-on-accent'],
  ['border', 'border'],
  ['border-strong', 'border-strong'],
  ['control', 'border-control'],
  ['accent', 'accent'],
  ['accent2', 'accent-hover'],
  ['line', 'accent-line'],
  ['line2', 'accent-line-2'],
  ['fill', 'accent-fill'],
  ['focus', 'focus'],
  ['info', 'info'],
  ['success', 'success'],
  ['warn', 'warning'],
  ['error-text', 'error'],
  ['sunk', 'sunk'],
  ['code', 'code'],
  ['danger', 'danger'],
  ['ok', 'ok'],
];

// Divergences that are known and intentional: "<theme>:<forum token>".
// Keep this list short and explain each entry. Currently none.
const KNOWN_DIVERGENCES: string[] = [];

const normalize = (value: string | undefined) => {
  if (!value) return undefined;
  let v = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (short)
    v = `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return v;
};

const readAppTokens = (): Record<Theme, Record<string, string>> => {
  const keys = PAIRS.map(([, key]) => key);
  const emit = (theme: Theme) =>
    keys
      .map(
        (key) =>
          `--${key}: #{meta.inspect(map.get(c.$theme-${theme}, '${key}'))};`
      )
      .join('\n');
  const source = `
    @use 'sass:map';
    @use 'sass:meta';
    @use 'styles/config/colors' as c;
    .dark { ${emit('dark')} }
    .light { ${emit('light')} }
  `;
  const css = sass.compileString(source, { loadPaths: [root] }).css;
  const out: Record<Theme, Record<string, string>> = { dark: {}, light: {} };
  let current: Theme = 'dark';
  for (const line of css.split('\n')) {
    if (line.startsWith('.dark')) current = 'dark';
    else if (line.startsWith('.light')) current = 'light';
    const m = /^\s*--([\w-]+):\s*(.+?);?\s*$/.exec(line);
    if (m) out[current][m[1]] = m[2];
  }
  return out;
};

// Declarations of the token block that starts at `start`, up to the first
// nested rule (a `{` after the block's own opening brace).
const readForumBlock = (css: string, start: number) => {
  const open = css.indexOf('{', start);
  const rest = css.slice(open + 1);
  const nested = rest.search(/\{/);
  const close = rest.indexOf('}');
  const end = nested !== -1 && nested < close ? nested : close;
  const tokens: Record<string, string> = {};
  for (const m of rest.slice(0, end).matchAll(/--if-([\w-]+):\s*([^;]+);/g)) {
    tokens[m[1]] = m[2];
  }
  return tokens;
};

const readForumTokens = (): Record<Theme, Record<string, string>> => {
  const css = readFileSync(forumCssPath, 'utf8');
  const darkStart = css.indexOf('html.ifdb body,');
  const media = css.indexOf('@media (prefers-color-scheme: light)');
  const lightStart = css.indexOf('html.ifdb:not(#i) body', media);
  if (darkStart === -1 || media === -1 || lightStart === -1) {
    throw new Error('Could not locate the token blocks in css-base.css');
  }
  return {
    dark: readForumBlock(css, darkStart),
    light: readForumBlock(css, lightStart),
  };
};

const main = () => {
  if (!existsSync(forumCssPath)) {
    console.warn(
      'Aviso: .forum-frontend/css-base.css não existe (pasta ignorada pelo git). Nada a verificar.'
    );
    return;
  }
  const app = readAppTokens();
  const forum = readForumTokens();
  let failures = 0;
  let known = 0;

  for (const theme of ['dark', 'light'] as const) {
    console.log(`\n${theme === 'dark' ? 'Escuro' : 'Claro'}`);
    for (const [forumKey, appKey] of PAIRS) {
      const a = normalize(app[theme][appKey]);
      const f = normalize(forum[theme][forumKey] ?? forum.dark[forumKey]);
      const same = a !== undefined && a === f;
      const isKnown = KNOWN_DIVERGENCES.includes(`${theme}:${forumKey}`);
      const mark = same ? '✓' : isKnown ? '≠ (conhecida)' : '≠';
      if (!same) {
        if (isKnown) known++;
        else failures++;
      }
      const detail = same ? '' : `  app=${a} fórum=${f}`;
      console.log(`  ${mark.padEnd(13)} ${forumKey.padEnd(14)}${detail}`);
    }
  }

  console.log(
    `\n${failures} divergência(s)${known ? `, ${known} conhecida(s)` : ''}.`
  );
  if (failures > 0) process.exitCode = 1;
};

main();
