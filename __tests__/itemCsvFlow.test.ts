import assert from 'node:assert/strict';
import {
  classifyCsvApply,
  decodeAs,
  initialChoices,
  needsNewShop,
  problemOf,
  readSheet,
  requestBodyOf,
  unresolved,
  valuesOf,
  warningGroupsOf,
  type CsvReport,
} from '../components/ItemCatalog/ImportModal/csvFlow';
import type { ICategoryView } from '../lib/itemCatalog';

let failed = false;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL  ${name}\n`, error);
  }
};

const cat = (key: string, name: string) =>
  ({ key, name, slug: name.toLowerCase(), topic: 'app' }) as ICategoryView;
const cats = [
  cat('t17:espadas', 'Espadas'),
  cat('t17:escudos', 'Escudos'),
  cat('t18:escudos', 'Escudos'),
];

test('readSheet flags a header-only file', () => {
  assert.equal(readSheet('Nome;Rank', 'many').problem?.reason, 'empty');
});
test('readSheet flags many rows in single mode (but not a 2-col sheet)', () => {
  const wide = 'Nome;Rank;Dano\na;b;c\nd;e;f';
  assert.equal(readSheet(wide, 'single').problem?.reason, 'ambiguous-single');
  assert.equal(readSheet(wide, 'many').problem, null);
  const tall = 'Campo;Valor\nNome;x\nRank;A';
  assert.equal(readSheet(tall, 'single').problem, null);
});
test('readSheet maps parser limits to reasons', () => {
  const cols = Array.from({ length: 40 }, (_, i) => `c${i}`).join(';');
  assert.equal(
    readSheet(`${cols}\n1`, 'many').problem?.reason,
    'too-many-columns'
  );
});
test('readSheet counts garbled accents', () => {
  assert.equal(readSheet('Nome;x\nEspa\u00c3\u00a7o;1', 'many').garbled, 1);
});
test('decodeAs reads windows-1252 and strips BOM', () => {
  assert.equal(
    decodeAs(new Uint8Array([0x61, 0xe7]), 'windows-1252'),
    'a\u00e7'
  );
  assert.equal(
    decodeAs(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]), 'utf-8'),
    'a'
  );
});
test('valuesOf classifies and sorts values', () => {
  const grid = [
    ['Nome', 'Categoria'],
    ['a', 'Espadas'],
    ['b', 'espadas'],
    ['c', 'Escudos'],
    ['d', ''],
    ['e', 'Poções'],
  ];
  const values = valuesOf(grid, 1, cats);
  const byValue = Object.fromEntries(values.map((v) => [v.value, v]));
  assert.equal(byValue['Espadas'].rows, 2);
  assert.equal(byValue['Espadas'].state.kind, 'match');
  assert.equal(byValue['Escudos'].state.kind, 'ambiguous');
  assert.equal(byValue['Poções'].state.kind, 'new');
  assert.equal(values[0].state.kind, 'ambiguous');
  assert.equal(values[values.length - 1].state.kind, 'blank');
  assert.deepEqual(
    unresolved(values, {}).map((v) => v.value),
    ['Escudos']
  );
});
test('suggestions start on the suggested category', () => {
  const values = valuesOf(
    [
      ['Nome', 'Categoria'],
      ['a', 'Espadaz'],
    ],
    1,
    cats
  );
  assert.equal(values[0].state.kind, 'suggestion');
  assert.deepEqual(initialChoices(values), {
    espadaz: { kind: 'key', key: 't17:espadas' },
  });
});
test('requestBodyOf sends columnMap as pairs and base64 when given', () => {
  const body = requestBodyOf({
    mode: 'single',
    csvBase64: 'QQ==',
    existing: 'update',
    categoryKey: 't17:espadas',
    columnMap: { Peso: 'peso', $x: '' },
  });
  assert.equal(body.csv, undefined);
  assert.equal(body.csvBase64, 'QQ==');
  assert.deepEqual(body.columnMap, [
    ['Peso', 'peso'],
    ['$x', ''],
  ]);
});
test('requestBodyOf builds resolutions and the blank destination', () => {
  const grid = [
    ['Nome', 'Categoria'],
    ['a', 'Escudos'],
    ['b', 'Poções'],
  ];
  const values = valuesOf(grid, 1, cats);
  const body = requestBodyOf({
    mode: 'many',
    csv: 'x',
    existing: 'skip',
    categoryColumn: 'Categoria',
    categoryKey: null,
    values,
    choices: { escudos: { kind: 'key', key: 't18:escudos' } },
  });
  assert.equal(body.categoryColumn, 'Categoria');
  assert.deepEqual(body.resolutions, [
    { value: 'Escudos', key: 't18:escudos' },
  ]);
});
test('requestBodyOf forces every value to the destination for "none"', () => {
  const values = valuesOf(
    [
      ['Nome', 'Categoria'],
      ['a', 'Espadas'],
      ['b', 'X'],
    ],
    1,
    cats
  );
  const body = requestBodyOf({
    mode: 'many',
    csv: 'x',
    existing: 'update',
    categoryKey: 't17:espadas',
    forceAll: values,
  });
  assert.equal(body.categoryColumn, undefined);
  assert.equal((body.resolutions as unknown[]).length, 2);
});
test('classifyCsvApply reads the reason, not a code', () => {
  const r = (status: number, reason?: string) =>
    classifyCsvApply({
      ok: status >= 200 && status < 400,
      status,
      data: { reason },
    }).kind;
  assert.equal(r(200), 'done');
  assert.equal(r(409, 'preview-expired'), 'expired');
  assert.equal(r(409, 'plan-changed'), 'changed');
  assert.equal(r(409, 'busy'), 'busy');
  assert.equal(r(400, 'bad-input'), 'rejected');
  assert.equal(r(500, 'internal'), 'partial');
  assert.equal(r(0), 'partial');
});
test('problemOf routes reasons to the right step', () => {
  assert.equal(problemOf('too-large', 'x').scope, 'file');
  assert.equal(problemOf('unknown-category', 'x').scope, 'target');
  assert.equal(problemOf('unauthenticated', 'x').scope, 'general');
});
test('warningGroupsOf groups by kind and skips the no-category line', () => {
  const report = {
    categories: [
      {
        name: 'Espadas',
        items: [{ name: 'A', warnings: ['preço inválido'] }],
        columns: [
          { header: 'Peso', status: 'unmapped', warnings: [] },
          { header: 'Rank', status: 'matched', warnings: ['x'] },
        ],
      },
    ],
    skippedRows: [
      { line: 3, name: 'B', reason: 'duplicate-name', message: 'repetido' },
      { line: 4, name: 'C', reason: 'no-category', message: 'sem' },
    ],
    warnings: ['2 linhas sem categoria foram puladas.', 'outro'],
  } as unknown as CsvReport;
  const g = warningGroupsOf(report);
  assert.equal(g.cells[0].entries.length, 1);
  assert.equal(g.columns[0].entries.length, 2);
  assert.equal(g.rows[0].entries.length, 1);
  assert.equal(g.sheet.length, 1);
  assert.equal(g.total, 5);
});

test('newCategoryShop only goes out when asked, and needsNewShop sees new categories', () => {
  const values = valuesOf(
    [
      ['Nome', 'Categoria'],
      ['A', 'Inédita'],
      ['B', 'Espadas'],
    ],
    1,
    cats
  );
  assert.equal(needsNewShop(values, {}), true);
  assert.equal(
    needsNewShop(
      values.filter((v) => v.value === 'Espadas'),
      {}
    ),
    false
  );
  const body = requestBodyOf({
    mode: 'many',
    csv: 'x',
    existing: 'update',
    categoryColumn: 'Categoria',
    values,
    choices: {},
    newCategoryShop: 't18',
  });
  assert.equal(body.newCategoryShop, 't18');
  assert.equal(
    'newCategoryShop' in
      requestBodyOf({ mode: 'many', csv: 'x', existing: 'update' }),
    false
  );
});

if (failed) process.exit(1);
