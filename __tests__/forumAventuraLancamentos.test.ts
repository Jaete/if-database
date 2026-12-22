/**
 * Forum script aventura-lancamentos.js (the [dar-xp]/[dar-item] cards): the
 * rows read from the structured status, and the panel's "open this screen in
 * the modal" message with its strict path whitelist. Runs the real file in a
 * vm with a minimal window/document. `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const APP = 'https://app.test';
const source = readFileSync(
  path.join(process.cwd(), '.forum-frontend/aventura-lancamentos.js'),
  'utf8'
);

interface IRow {
  lead: string;
  what: string;
  why: string;
  name?: boolean;
}
interface IApi {
  safeScreenPath: (raw: unknown) => { path: string; label: string } | null;
  rowsOfEntry: (entry: unknown) => IRow[];
}

const frameWindow = {};
const opened: { path: string; label: string }[] = [];
const listeners: Record<string, ((event: unknown) => void)[]> = {};
const win: Record<string, unknown> = {
  IFDB: { appBase: () => APP },
  IFDBModal: {
    open: (p: string, label: string) => opened.push({ path: p, label }),
  },
  addEventListener: (type: string, fn: (event: unknown) => void) => {
    (listeners[type] ??= []).push(fn);
  },
  setTimeout: () => 0,
  clearTimeout: () => undefined,
  open: () => undefined,
  location: { href: '' },
};
const doc = {
  readyState: 'complete',
  body: null,
  querySelectorAll: (selector: string) =>
    selector === 'iframe.aventura-embed'
      ? [{ contentWindow: frameWindow, parentNode: null }]
      : [],
  getElementById: () => null,
  addEventListener: () => undefined,
};
win.window = win;
win.document = doc;
vm.runInNewContext(source, win);
const raw = win.IFDBAventuraLanc as IApi;
// Objects from the vm realm: round-trip so deepEqual sees plain arrays.
const api: IApi = {
  safeScreenPath: (p) => raw.safeScreenPath(p),
  rowsOfEntry: (e) => JSON.parse(JSON.stringify(raw.rowsOfEntry(e))),
};

const send = (event: Record<string, unknown>) =>
  (listeners.message ?? []).forEach((fn) => fn(event));
const msg = (p: unknown, extra: Record<string, unknown> = {}) => ({
  origin: APP,
  source: frameWindow,
  data: { source: 'ifdb-embed', type: 'embed:open-aventura', path: p },
  ...extra,
});

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const ID = 'a'.repeat(24);

test('whitelist: accepts only the three screens with post/only/edit', () => {
  const ok = [
    '/embed/aventura/990001/dar-xp?post=14',
    `/embed/aventura/990001/dar-item?post=14&only=${ID}`,
    `/embed/aventura/990001/dar-xp?post=14&edit=${ID}`,
    '/embed/aventura/990001/finalizar',
    '/embed/aventura/990001/finalizar?post=3',
  ];
  for (const p of ok) assert.equal(api.safeScreenPath(p)?.path, p, p);
  const bad = [
    'https://evil.test/embed/aventura/1/dar-xp',
    '//evil.test/embed/aventura/1/dar-xp',
    '/embed/aventura/abc/dar-xp',
    '/embed/aventura/1/dar-xp/../../x',
    '/embed/aventura/1/outra',
    '/embed/aventura/1/dar-xp?post=x',
    '/embed/aventura/1/dar-xp?post=1&post=2',
    '/embed/aventura/1/dar-xp?post=1&next=/x',
    '/embed/aventura/1/dar-xp?only=123',
    `/embed/aventura/1/dar-xp?edit=${ID}z`,
    '/embed/aventura/1/dar-xp?post=1#x',
    '/embed/aventura/1/dar-xp?post=1%2f',
    '/api/embed/adventures/1/status',
    '',
    null,
    42,
  ];
  for (const p of bad) assert.equal(api.safeScreenPath(p), null, String(p));
});

test('panel message opens the modal with the rebuilt path', () => {
  opened.length = 0;
  send(msg(`/embed/aventura/990001/dar-item?post=14&only=${ID}`));
  assert.deepEqual(opened, [
    {
      path: `/embed/aventura/990001/dar-item?post=14&only=${ID}`,
      label: 'Dar item',
    },
  ]);
});

test('panel message: wrong origin, frame, type or path is ignored', () => {
  opened.length = 0;
  send(msg('/embed/aventura/1/dar-xp?post=1', { origin: 'https://evil.test' }));
  send(msg('/embed/aventura/1/dar-xp?post=1', { source: {} }));
  send(
    msg('/embed/aventura/1/dar-xp?post=1', {
      data: { source: 'ifdb-embed', type: 'modal:close', path: '/x' },
    })
  );
  send(
    msg('/embed/aventura/1/dar-xp?post=1', {
      data: { source: 'other', type: 'embed:open-aventura', path: '/x' },
    })
  );
  send(msg('/api/anything'));
  assert.deepEqual(opened, []);
});

test('rows: structured rows and reason, reason may contain " — "', () => {
  const rows = api.rowsOfEntry({
    kind: 'xp',
    summary: 'ignored',
    reason: 'Boa cena — com travessão',
    rows: [
      { who: 'Ana', xp: 100 },
      { who: 'Bia', xp: 250 },
      { who: 'Caio', xp: 100 },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.lead, r.what, r.why]),
    [
      ['+100 XP', 'Ana, Caio', 'Boa cena — com travessão'],
      ['+250 XP', 'Bia', ''],
    ]
  );
});

test('rows: item names with "; " and " para " stay whole', () => {
  const rows = api.rowsOfEntry({
    kind: 'item',
    summary: 'ignored',
    reason: null,
    rows: [
      {
        who: 'Ana',
        items: [
          { name: 'Poção; grande', qty: 1 },
          { name: 'Carta para o rei', qty: 2 },
        ],
        gil: 1500,
      },
      { who: 'Bia', gil: 10 },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].lead, 'Ana');
  assert.ok(rows[0].name);
  assert.equal(
    rows[0].what,
    `Poção; grande, 2× Carta para o rei, ${(1500).toLocaleString('pt-BR')} gil`
  );
  assert.equal(rows[1].what, '10 gil');
});

test('rows: without `rows` it falls back to the summary', () => {
  const rows = api.rowsOfEntry({
    kind: 'xp',
    summary: '+500 XP: Ana, Bia — motivo',
  });
  assert.deepEqual(
    rows.map((r) => [r.lead, r.what, r.why]),
    [['+500 XP', 'Ana, Bia', 'motivo']]
  );
});

if (failed) {
  console.error(`${failed} failing`);
  process.exit(1);
}
console.log('forumAventuraLancamentos: ok');
