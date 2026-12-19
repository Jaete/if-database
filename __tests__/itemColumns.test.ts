/**
 * Colunas genéricas das categorias de item (módulo puro). Os cabeçalhos são o
 * retrato das 35 categorias reais do banco em 17/12/2026.
 * `npm run test:item-columns`.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  camelCase,
  canRemoveColumn,
  cleanCells,
  cleanColumnDefs,
  columnChangeImpact,
  columnDefsOf,
  columnKey,
  COLUMN_ID_PATTERN,
  deriveColumnDefs,
  defaultNewCategoryDefs,
  generateColumnId,
  isForbiddenKey,
  norm,
  parseNumber,
  ROLE_TABLE,
  roleOfHeader,
  type IColumnDef,
} from '../lib/itemColumns';
import {
  addColumn,
  addRoleColumn,
  canAddColumn,
  finalizeIds,
  freeRoles,
  isColumnRemovable,
  mapServerColumnErrors,
  moveColumn,
  setColumnType,
  validateDefs,
} from '../lib/itemColumnsEdit';
import { flagBlockedReason } from '../lib/itemColumnLabels';
import {
  allowedItemKinds,
  customColumnsOf,
  cleanNewCategoryInput,
  defaultKindOf,
  isRoleHidden,
  kindsOfCategory,
  roleCellShown,
  shopIdOf,
  unsupportedItemKeys,
} from '../lib/itemCatalog';
import { columnKey as catalogColumnKey } from '../lib/itemCatalog';
import { cleanItemInput } from '../lib/itemCatalog';
import {
  camelCase as serviceCamelCase,
  parseShopTopic,
} from '../services/itemTopic.service';

import {
  BUILDER_ROLES,
  COLUMN_ROLES as ROLES_ALL,
  V2_ONLY_ROLES,
  nameColumnIndex,
} from '../lib/itemColumns';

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

const REAL_COLUMNS: string[][] = [
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade', 'Alcance extra'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade', 'Alcance extra'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Categoria', 'Custo', 'Alcance', 'Dano', 'Tiros'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Dano', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'CA', 'Habilidades'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'CA', 'Habilidades'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'CA', 'Habilidades'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'CA', 'Habilidades'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Alvo', 'Efeito'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon.', 'Habilidade'],
  ['Tipo', 'Tier', 'Custo', 'Dispon', 'Dano', 'Notas'],
  ['Tipo', 'Tier', 'Custo', 'Dispon', 'Dano', 'Notas'],
  ['Descrição', 'Custo', 'Dispon.'],
  ['Qualidade do quarto', 'Preço', 'Tipo de descanso'],
  ['Kit', 'Conteúdo', 'Preço'],
  ['Item', 'Descrição', 'Preço (Gil)'],
  ['Feitiço', 'Descrição', 'Custo de Mana'],
  [],
];
const HEADERS = [...new Set(REAL_COLUMNS.flat())];

const def = (over: Partial<IColumnDef> & { id: string }): IColumnDef => ({
  label: over.id,
  role: null,
  type: 'text',
  required: false,
  table: true,
  sortable: true,
  filterable: false,
  searchable: true,
  ...over,
});
const NAME = def({ id: 'nome', label: 'Nome', role: 'name', required: true });
const errs = (r: ReturnType<typeof cleanColumnDefs>) =>
  r.ok ? '' : r.errors.join(' | ');

test('derives defs for the 35 real categories', () => {
  assert.equal(REAL_COLUMNS.length, 35);
  for (const columns of REAL_COLUMNS) {
    const defs = columnDefsOf({ columns });
    // Categoria sem cabeçalhos (nenhuma hoje) cai no padrão Nome + Preço.
    assert.equal(defs.length, columns.length || 2);
    assert.equal(defs.filter((d) => d.role === 'name').length, 1);
    assert.equal(defs[0].role, 'name');
    assert.equal(new Set(defs.map((d) => d.id)).size, defs.length);
    defs.forEach((d, i) => {
      assert.ok(COLUMN_ID_PATTERN.test(d.id), d.id);
      assert.equal(d.forumHeader, columns[i]);
    });
    const roles = defs.map((d) => d.role).filter(Boolean);
    assert.equal(new Set(roles).size, roles.length);
  }
});

test('derivation of the 35 real categories is byte-identical to before phase 0', () => {
  // sha1 do JSON de columnDefsOf para REAL_COLUMNS, calculado com lib/itemColumns
  // de HEAD (e34cad1..1f650f7) antes dos papéis novos.
  const json = JSON.stringify(
    REAL_COLUMNS.map((columns) => columnDefsOf({ columns }))
  );
  assert.equal(
    crypto.createHash('sha1').update(json).digest('hex'),
    '5f9428b950f8480cbdd359cf51123efe63879510'
  );
});

test('legacy derivation: fixed headers get roles, the rest are text extras', () => {
  const defs = columnDefsOf({
    columns: ['Tipo', 'Tier', 'Preço', 'Dispon.', 'Dano', 'Alcance extra'],
  });
  assert.deepEqual(
    defs.map((d) => [d.role, d.type]),
    [
      ['name', 'text'],
      ['tier', 'select'],
      ['price', 'gil'],
      ['availability', 'number'],
      ['damage', 'text'],
      [null, 'text'],
    ]
  );
  assert.equal(defs[5].id, 'alcanceExtra');
  assert.equal(defs[0].required, true);
});

test('legacy derivation: repeated roles and ids are deduplicated', () => {
  const defs = columnDefsOf({
    columns: ['Item', 'Custo', 'Preço', 'Notas', 'Efeito', 'Tiros', 'Tiros'],
  });
  assert.deepEqual(
    defs.map((d) => d.role),
    ['name', 'price', null, 'effects', null, null, null]
  );
  assert.equal(new Set(defs.map((d) => d.id)).size, defs.length);
});

test('columnDefsOf never throws on bad input', () => {
  for (const bad of [
    {},
    { columns: null },
    { columns: [1, null, {}] },
    { columns: ['', '###', 'constructor', '$x'], columnDefs: 'x' },
  ]) {
    const defs = columnDefsOf(bad);
    assert.ok(defs.length >= 1);
    assert.ok(defs.every((d) => !isForbiddenKey(d.id)));
  }
  assert.deepEqual(columnDefsOf({ columns: [] }), defaultNewCategoryDefs());
});

test('columnDefsOf returns valid columnDefs cleaned, ignores invalid ones', () => {
  const stored = [{ ...NAME, junk: 1 }];
  assert.deepEqual(
    columnDefsOf({ columns: ['X'], columnDefs: stored }).map((d) => d.id),
    ['nome']
  );
  assert.equal(
    columnDefsOf({ columns: ['X'], columnDefs: [{ id: 'a' }] })[0].forumHeader,
    'X'
  );
});

test('columnKey is identical to the importer camelCase for every real header', () => {
  for (const h of [...HEADERS, 'Tiros &amp; Alcance', 'Ação  Rápida!', '']) {
    assert.equal(columnKey(h), serviceCamelCase(h), h);
    assert.equal(columnKey(h), camelCase(h), h);
    assert.equal(catalogColumnKey(h), columnKey(h), h);
  }
  assert.equal(columnKey('Alcance extra'), 'alcanceExtra');
  assert.equal(columnKey('Preço (Gil)'), 'precoGil');
});

test('ROLE_TABLE headers match the importer header recognition', () => {
  const expected: Record<string, string> = {
    nome: 'name',
    equipamento: 'name',
    item: 'name',
    tipo: 'name',
    kit: 'name',
    feitico: 'name',
    tier: 'tier',
    rank: 'tier',
    custo: 'price',
    preco: 'price',
    'preco gil': 'price',
    valor: 'price',
    dispon: 'availability',
    disponibilidade: 'availability',
    habilidade: 'effects',
    habilidades: 'effects',
    notas: 'effects',
    efeito: 'effects',
    dano: 'damage',
    ca: 'ac',
    alvo: 'target',
    conteudo: 'contents',
    descricao: 'description',
  };
  // Só valem em tabelas do formato novo (com coluna de imagem).
  const v2: Record<string, string> = {
    imagem: 'image',
    'empunhadura e propriedades': 'properties',
    empunhadura: 'properties',
    propriedades: 'properties',
    alcance: 'range',
    quantidade: 'packSize',
  };
  for (const [header, role] of Object.entries(expected)) {
    assert.equal(roleOfHeader(header), role, header);
    assert.equal(roleOfHeader(header, 'v2'), role, header);
  }
  for (const [header, role] of Object.entries(v2)) {
    assert.equal(roleOfHeader(header, 'v2'), role, header);
    // No legado "Alcance" e afins continuam colunas extras.
    assert.equal(roleOfHeader(header), null, header);
  }
  const all = Object.values(ROLE_TABLE).flatMap((r) => r.headers);
  assert.equal(
    all.length,
    Object.keys(expected).length + Object.keys(v2).length
  );
  assert.equal(new Set(all).size, all.length);
  for (const h of HEADERS) {
    const known = Object.hasOwn(expected, norm(h));
    assert.equal(roleOfHeader(h) !== null, known, h);
  }
  assert.equal(roleOfHeader('Alcance extra', 'v2'), null);
});

test('HEADER_FIELDS comes from ROLE_TABLE: the importer reads the same roles', () => {
  const html = (headers: string[]) =>
    `<div class="postbody"><div class="content clearfix"><div><strong>Cat</strong><br /><table><tr>${headers
      .map((h) => `<td>${h}</td>`)
      .join('')}</tr><tr>${headers
      .map(() => '<td>1</td>')
      .join('')}</tr></table></div></div></div>`;
  const legacy = parseShopTopic(
    html(['Tipo', 'Tier', 'Alcance', 'Custo']),
    'https://x/t99-x'
  );
  assert.deepEqual(legacy.items[0].extra, { alcance: '1' });
  const v2 = parseShopTopic(
    html(['Imagem', 'Nome', 'Alcance', 'Valor']),
    'https://x/t99-x'
  );
  assert.equal(v2.items[0].range, '1');
  assert.equal(v2.items[0].price, 1);
  assert.deepEqual(v2.items[0].extra, {});
});

test('forbidden keys are rejected in ids, cells and extra', () => {
  for (const k of [
    '__proto__',
    'constructor',
    'prototype',
    'a$b',
    'a.b',
    '$x',
  ]) {
    assert.ok(isForbiddenKey(k), k);
    const r = cleanColumnDefs([NAME, def({ id: k })]);
    assert.equal(r.ok, false, k);
  }
  const bad = JSON.parse('{"__proto__": "x", "nome": "A", "a.b": "y"}');
  const { cells, errors } = cleanCells([NAME], bad);
  assert.deepEqual(cells, { nome: 'A' });
  assert.deepEqual(errors.map((e) => e.columnId).sort(), ['__proto__', 'a.b']);
  assert.equal(Object.getPrototypeOf(cells), Object.prototype);
  assert.equal(({} as Record<string, unknown>).x, undefined);
  assert.throws(() =>
    cleanItemInput(
      { extra: JSON.parse('{"__proto__": "x"}') },
      { partial: true }
    )
  );
  assert.throws(() =>
    cleanItemInput({ extra: { 'a.b': 'x' } }, { partial: true })
  );
  const ok = cleanItemInput(
    { extra: { tiros: 6, ativo: true, v: ' x ', z: '' } },
    { partial: true }
  );
  assert.deepEqual((ok as { extra: unknown }).extra, {
    tiros: 6,
    ativo: true,
    v: 'x',
  });
});

test('limits: 30 columns, 50 options, 60-char label, name rules', () => {
  const many = Array.from({ length: 31 }, (_, i) =>
    def({ id: `c${i}`, label: `C${i}` })
  );
  assert.equal(cleanColumnDefs([NAME, ...many.slice(1)]).ok, false);
  const thirty = [
    NAME,
    ...Array.from({ length: 29 }, (_, i) => def({ id: `c${i}` })),
  ];
  assert.equal(cleanColumnDefs(thirty).ok, true);
  assert.equal(cleanColumnDefs([...thirty, def({ id: 'extra1' })]).ok, false);

  const opts = (n: number) => Array.from({ length: n }, (_, i) => `o${i}`);
  const sel = (options: string[]) => def({ id: 's', type: 'select', options });
  assert.equal(cleanColumnDefs([NAME, sel(opts(50))]).ok, true);
  assert.equal(cleanColumnDefs([NAME, sel(opts(51))]).ok, false);
  assert.equal(cleanColumnDefs([NAME, sel([])]).ok, false);
  assert.equal(cleanColumnDefs([NAME, sel(['a', 'a'])]).ok, false);
  assert.equal(cleanColumnDefs([NAME, sel(['a', ' '])]).ok, false);
  assert.equal(cleanColumnDefs([NAME, sel(['x'.repeat(61)])]).ok, false);

  assert.equal(
    cleanColumnDefs([NAME, def({ id: 'a', label: 'x'.repeat(60) })]).ok,
    true
  );
  assert.equal(
    cleanColumnDefs([NAME, def({ id: 'a', label: 'x'.repeat(61) })]).ok,
    false
  );
  assert.equal(
    cleanColumnDefs([NAME, def({ id: 'a', label: '  ' })]).ok,
    false
  );

  assert.equal(cleanColumnDefs([def({ id: 'a' })]).ok, false);
  assert.match(errs(cleanColumnDefs([def({ id: 'a' })])), /nome/);
  assert.equal(
    cleanColumnDefs([NAME, def({ id: 'n2', role: 'name', required: true })]).ok,
    false
  );
  assert.equal(cleanColumnDefs([NAME, NAME]).ok, false);
  const p = def({ id: 'p', role: 'price', type: 'gil' });
  assert.equal(cleanColumnDefs([NAME, p, { ...p, id: 'p2' }]).ok, false);
  assert.equal(
    cleanColumnDefs([def({ id: 'a' })], { requireName: false }).ok,
    true
  );
  assert.equal(cleanColumnDefs('x').ok, false);
});

test('role/type coherence and option, unit, link rules', () => {
  const bad = (d: Partial<IColumnDef> & { id: string }) =>
    cleanColumnDefs([NAME, def(d)]).ok;
  assert.equal(bad({ id: 'a', role: 'price', type: 'text' }), false);
  assert.equal(bad({ id: 'a', role: 'price', type: 'gil' }), true);
  assert.equal(bad({ id: 'a', role: 'tier', type: 'bool' }), false);
  assert.equal(bad({ id: 'a', role: 'tier', type: 'number' }), true);
  assert.equal(bad({ id: 'a', role: 'availability', type: 'gil' }), false);
  assert.equal(bad({ id: 'a', role: 'availability', type: 'text' }), true);
  assert.equal(bad({ id: 'a', role: 'damage', type: 'number' }), false);
  assert.equal(bad({ id: 'a', options: ['x'] }), false);
  assert.equal(bad({ id: 'a', unit: 'm' }), false);
  assert.equal(bad({ id: 'a', type: 'number', unit: 'm' }), true);
  assert.equal(bad({ id: 'a', type: 'number', asLink: true }), false);
  assert.equal(bad({ id: 'a', asLink: true }), true);
  assert.equal(bad({ id: 'a', type: 'gil', unit: 'g' }), false);
  assert.equal(cleanColumnDefs([{ ...NAME, type: 'longtext' }]).ok, false);
  assert.equal(cleanColumnDefs([{ ...NAME, required: false }]).ok, false);
  assert.equal(
    cleanColumnDefs([{ ...NAME, id: 'proto' + '1', type: 'nope' }]).ok,
    false
  );
  assert.equal(cleanColumnDefs([NAME, def({ id: 'Bad' })]).ok, false);
  assert.equal(cleanColumnDefs([NAME, def({ id: 'a', width: 0 })]).ok, false);
  assert.equal(cleanColumnDefs([NAME, def({ id: 'a', width: 120 })]).ok, true);
  const trimmed = cleanColumnDefs([{ ...NAME, label: '  Nome  ' }]);
  assert.equal(trimmed.ok && trimmed.defs[0].label, 'Nome');
});

test('cell coercion per type, including pt-BR numbers', () => {
  const defs = [
    NAME,
    def({ id: 'n', label: 'N', type: 'number' }),
    def({ id: 'g', label: 'G', type: 'gil' }),
    def({ id: 'b', label: 'B', type: 'bool' }),
    def({ id: 's', label: 'S', type: 'select', options: ['A', 'B'] }),
    def({ id: 't', label: 'T', type: 'text' }),
    def({ id: 'l', label: 'L', type: 'longtext' }),
  ];
  const run = (cells: Record<string, unknown>) =>
    cleanCells(defs, { nome: 'X', ...cells });
  assert.equal(run({ n: '1.234,5' }).cells.n, 1234.5);
  assert.equal(run({ n: '1234.5' }).cells.n, 1234.5);
  assert.equal(run({ n: '1234,5' }).cells.n, 1234.5);
  assert.equal(run({ n: '1.234' }).cells.n, 1234);
  assert.equal(run({ n: 7 }).cells.n, 7);
  assert.equal(run({ n: '-2,5' }).cells.n, -2.5);
  assert.equal(run({ n: 'abc' }).errors[0].columnId, 'n');
  assert.equal(run({ n: Infinity }).errors[0].columnId, 'n');
  assert.equal(parseNumber('1.2.3'), null);
  assert.equal(run({ g: '1.500' }).cells.g, 1500);
  assert.equal(run({ g: '1,5' }).errors[0].columnId, 'g');
  assert.equal(run({ g: -1 }).errors[0].columnId, 'g');
  for (const v of [true, 'true', 'sim', 'Sim'])
    assert.equal(run({ b: v }).cells.b, true);
  for (const v of [false, 'false', 'não', 'nao'])
    assert.equal(run({ b: v }).cells.b, false);
  assert.equal(run({ b: 'talvez' }).errors[0].columnId, 'b');
  assert.equal(run({ s: ' A ' }).cells.s, 'A');
  assert.equal(run({ s: 'C' }).errors[0].columnId, 's');
  assert.equal(run({ t: '  oi ' }).cells.t, 'oi');
  assert.equal(run({ t: 'x'.repeat(300) }).errors.length, 0);
  assert.equal(run({ t: 'x'.repeat(301) }).errors[0].columnId, 't');
  assert.equal(run({ l: 'x'.repeat(4000) }).errors.length, 0);
  assert.equal(run({ l: 'x'.repeat(4001) }).errors[0].columnId, 'l');
  assert.deepEqual(
    run({ n: '', t: '  ', s: null, g: undefined, zzz: 1 }).cells,
    { nome: 'X' }
  );
  assert.deepEqual(
    cleanCells(defs, { n: 1 }).errors.map((e) => e.columnId),
    ['nome']
  );
  assert.equal(cleanCells(defs, 'x').errors.length, 1);
  assert.equal(cleanCells(defs, null).errors.length, 1);
  assert.equal(run({ b: false }).cells.b, false);
});

test('columnChangeImpact: removal, type change, options, role', () => {
  const old = [
    NAME,
    def({ id: 'tiros', label: 'Tiros' }),
    def({ id: 'obs', label: 'Obs' }),
    def({ id: 'p', label: 'Preço', role: 'price', type: 'gil' }),
    def({ id: 'cor', label: 'Cor', type: 'select', options: ['a', 'b'] }),
  ];
  const items = [
    { nome: 'A', tiros: '6', obs: 'x', cor: 'a' },
    { nome: 'B', tiros: '1.234,5', cor: 'b' },
    { nome: 'C', tiros: 'muitos', cor: 'a' },
    { nome: 'D' },
  ];
  const next = [
    NAME,
    def({ id: 'tiros', label: 'Tiros', type: 'number' }),
    def({ id: 'cor', label: 'Cor', type: 'select', options: ['a'] }),
    def({ id: 'novo', label: 'Novo' }),
  ];
  const r = columnChangeImpact(old, next, items);
  assert.deepEqual(
    r.removed.map((x) => [x.id, x.withData, x.blocked]),
    [
      ['obs', 1, false],
      ['p', 0, true],
    ]
  );
  const t = r.typeChanges.find((x) => x.id === 'tiros')!;
  assert.deepEqual([t.converted, t.lost, t.empty], [2, 1, 1]);
  assert.equal(t.examples.length, 3);
  assert.deepEqual(t.examples[2], { value: 'muitos', result: null });
  const c = r.typeChanges.find((x) => x.id === 'cor')!;
  assert.deepEqual([c.converted, c.lost, c.empty], [2, 1, 1]);
  assert.deepEqual(r.added, ['novo']);
  assert.deepEqual(r.roleChanges, []);
  const changed = columnChangeImpact(
    old,
    old.map((d) =>
      d.id === 'p' ? { ...d, role: null, type: 'text' as const } : d
    ),
    items
  );
  assert.deepEqual(changed.roleChanges, ['p']);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  assert.equal(canRemoveColumn(old[0]), false);
  assert.equal(canRemoveColumn(old[1]), true);
});

const INHERITED = [
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
];
const REAL_EXTRAS = [
  'alcanceExtra',
  'alcance',
  'tiros',
  'categoria',
  'formatoTabela',
  'tipoDeDescanso',
];

test('inherited Object.prototype names are forbidden everywhere', () => {
  for (const k of [
    ...INHERITED,
    ...Object.getOwnPropertyNames(Object.prototype),
  ]) {
    assert.ok(isForbiddenKey(k), k);
    if (COLUMN_ID_PATTERN.test(k)) {
      assert.equal(cleanColumnDefs([NAME, def({ id: k })]).ok, false, k);
    }
    const { errors } = cleanCells([NAME], { nome: 'A', [k]: 'x' });
    assert.deepEqual(
      errors.map((e) => e.columnId),
      [k],
      k
    );
    assert.throws(
      () => cleanItemInput({ extra: { [k]: 'x' } }, { partial: true }),
      k
    );
  }
  for (const label of [
    'To String',
    'Value Of',
    'Has Own Property',
    'Constructor',
  ]) {
    const id = generateColumnId(label);
    assert.ok(COLUMN_ID_PATTERN.test(id), id);
    assert.ok(!isForbiddenKey(id), id);
    assert.equal(cleanColumnDefs([NAME, def({ id, label })]).ok, true, id);
  }
  assert.equal(generateColumnId('To String'), 'toStringCol');
  for (const k of REAL_EXTRAS) {
    assert.ok(!isForbiddenKey(k), k);
    assert.equal(cleanColumnDefs([NAME, def({ id: k })]).ok, true, k);
  }
});

test('generateColumnId is unique, valid and never forbidden', () => {
  assert.equal(generateColumnId('Alcance extra'), 'alcanceExtra');
  assert.equal(
    generateColumnId('Alcance extra', ['alcanceExtra']),
    'alcanceExtra2'
  );
  const taken = new Set<string>();
  for (let i = 0; i < 12; i += 1) taken.add(generateColumnId('Tiros', taken));
  assert.equal(taken.size, 12);
  for (const label of [
    '',
    '###',
    '3 dados',
    'constructor',
    'prototype',
    '__proto__',
    '$x.y',
    'x'.repeat(200),
    'Ação Rápida',
  ]) {
    const id = generateColumnId(label, ['coluna', 'constructorCol']);
    assert.ok(COLUMN_ID_PATTERN.test(id), `${label} -> ${id}`);
    assert.ok(!isForbiddenKey(id), id);
  }
  assert.equal(generateColumnId('3 dados'), 'col3Dados');
  assert.equal(generateColumnId('constructor'), 'constructorCol');
  const long = 'x'.repeat(200);
  const first = generateColumnId(long);
  assert.notEqual(generateColumnId(long, [first]), first);
});

test('defaultNewCategoryDefs: Nome + Preço, valid', () => {
  const defs = defaultNewCategoryDefs();
  assert.deepEqual(
    defs.map((d) => [d.label, d.role, d.type, d.required]),
    [
      ['Nome', 'name', 'text', true],
      ['Preço', 'price', 'gil', false],
    ]
  );
  const r = cleanColumnDefs(defs);
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.defs, defs);
});

test('round trip: derived defs pass cleanColumnDefs unchanged', () => {
  for (const columns of REAL_COLUMNS) {
    const defs = columnDefsOf({ columns });
    const r = cleanColumnDefs(defs);
    assert.ok(r.ok, errs(r));
    assert.deepEqual(r.ok && r.defs, defs);
    assert.deepEqual(columnDefsOf({ columns: ['Z'], columnDefs: defs }), defs);
  }
});

test('legacy headers blank or over 60 chars still round-trip', () => {
  for (const columns of [
    ['Nome', '  ', ' '],
    ['Nome', 'x'.repeat(100)],
  ]) {
    const defs = deriveColumnDefs(columns);
    const r = cleanColumnDefs(defs);
    assert.ok(r.ok, errs(r));
    assert.deepEqual(r.ok && r.defs, defs);
  }
  assert.equal(deriveColumnDefs(['Nome', '  '])[1].forumHeader, undefined);
  assert.equal(
    deriveColumnDefs(['Nome', 'x'.repeat(100)])[1].forumHeader,
    'x'.repeat(60)
  );
});

test('numbers above 1e12 are rejected, as number and as text', () => {
  const big = '1' + '0'.repeat(300);
  assert.equal(parseNumber(1e300), null);
  assert.equal(parseNumber(big), null);
  assert.equal(parseNumber(1e12), 1e12);
  const n = def({ id: 'n', label: 'N', type: 'number' });
  const g = def({ id: 'g', label: 'G', type: 'gil' });
  for (const d of [n, g]) {
    for (const v of [1e300, big]) {
      const r = cleanCells([NAME, d], { nome: 'X', [d.id]: v });
      assert.equal(r.errors.length, 1, `${d.id} ${String(v).slice(0, 5)}`);
      assert.equal(r.errors[0].columnId, d.id);
      assert.equal(d.id in r.cells, false);
    }
  }
});

test('-0 is stored as 0 for number and gil', () => {
  assert.ok(Object.is(parseNumber('-0'), 0));
  assert.ok(Object.is(parseNumber(-0), 0));
  assert.ok(Object.is(parseNumber('-0,0'), 0));
  const defs = [
    NAME,
    def({ id: 'n', label: 'N', type: 'number' }),
    def({ id: 'g', label: 'G', type: 'gil' }),
  ];
  for (const v of ['-0', -0, '-0,0']) {
    const { cells, errors } = cleanCells(defs, { nome: 'X', n: v, g: v });
    assert.equal(errors.length, 0);
    assert.ok(Object.is(cells.n, 0), String(v));
    assert.ok(Object.is(cells.g, 0), String(v));
  }
});

test('columnChangeImpact examples are cut to 80 characters', () => {
  const r = columnChangeImpact(
    [NAME, def({ id: 't', label: 'T' })],
    [NAME, def({ id: 't', label: 'T', type: 'number' })],
    [{ nome: 'A', t: 'x'.repeat(5000) }]
  );
  const ex = r.typeChanges[0].examples[0];
  assert.ok(ex.value.length <= 80, String(ex.value.length));
  assert.ok(ex.value.endsWith('…'));
  assert.equal(ex.result, null);
  const short = columnChangeImpact(
    [NAME, def({ id: 't', label: 'T' })],
    [NAME, def({ id: 't', label: 'T', type: 'number' })],
    [{ nome: 'A', t: 'x'.repeat(80) }]
  );
  assert.equal(short.typeChanges[0].examples[0].value, 'x'.repeat(80));
});

test('column editing helpers: add, move, roles, ids', () => {
  const base = defaultNewCategoryDefs();
  const a = addColumn(base);
  const b = addColumn(a);
  assert.equal(b.length, base.length + 2);
  assert.equal(new Set(b.map((d) => d.id)).size, b.length);
  const moved = moveColumn(b, 0, 1);
  assert.equal(moved[1].id, b[0].id);
  assert.deepEqual(
    moveColumn(b, 0, 99).map((d) => d.id),
    b.map((d) => d.id)
  );
  assert.ok(canAddColumn(base));
  assert.ok(!canAddColumn(new Array(30).fill(0)));
  const roles = freeRoles(base, ['name', 'price', 'tier']);
  assert.ok(!roles.includes('name') && roles.includes('tier'));
  assert.equal(addRoleColumn(base, 'name').length, base.length);
  const labelled = b.map((d, i) =>
    d.label ? d : { ...d, label: `Campo ${i}` }
  );
  const fin = finalizeIds(labelled, new Set(base.map((d) => d.id)));
  assert.ok(fin.every((d) => COLUMN_ID_PATTERN.test(d.id)));
  assert.equal(fin[0].id, base[0].id);
});

test('validateDefs and mapServerColumnErrors', () => {
  const base = defaultNewCategoryDefs();
  assert.deepEqual(validateDefs(base), {});
  const withEmpty = addColumn(base);
  const errs = validateDefs(withEmpty);
  assert.ok(errs[withEmpty[withEmpty.length - 1].id]);
  const mapped = mapServerColumnErrors('Coluna "Nome": rótulo repetido.', base);
  assert.ok(mapped.byColumn[base[0].id] || mapped.general);
  assert.ok(flagBlockedReason({ ...base[0], type: 'longtext' }, 'sortable'));
  assert.equal(typeof setColumnType, 'function');
});

test('cleanNewCategoryInput whitelists and validates', () => {
  const ok = cleanNewCategoryInput({
    name: '  Pergaminhos ',
    shop: 't24',
    kind: 'misc',
    extra: 'x',
  }) as unknown as Record<string, unknown>;
  assert.equal(ok.name, 'Pergaminhos');
  assert.equal(ok.extra, undefined);
  assert.throws(() => cleanNewCategoryInput({ name: '', shop: 't24' }));
  assert.throws(() => cleanNewCategoryInput({ name: 'X', shop: 'nope' }));
  assert.equal(shopIdOf({ shop: 't24', topic: 'app' } as never), 't24');
});

test('isColumnRemovable: papel salvo trava, papel novo sai, Nome nunca', () => {
  const base = defaultNewCategoryDefs();
  const saved = new Set(base.map((d) => d.id));
  const name = base.find((d) => d.role === 'name') as IColumnDef;
  const price = base.find((d) => d.role === 'price') as IColumnDef;
  // Categoria nova: nada salvo, o Preço sai, o Nome não.
  assert.equal(isColumnRemovable(price, new Set()), true);
  assert.equal(isColumnRemovable(name, new Set()), false);
  // Já salvas: o papel trava.
  assert.equal(isColumnRemovable(price, saved), false);
  assert.equal(isColumnRemovable(name, saved), false);
  // Papel adicionado nesta edição sai, e o papel volta ao seletor.
  const withTier = addRoleColumn(base, 'tier');
  const tier = withTier[withTier.length - 1];
  assert.equal(isColumnRemovable(tier, saved), true);
  const without = withTier.filter((d) => d.id !== tier.id);
  assert.ok(freeRoles(without, ROLES_ALL).includes('tier'));
  // Sem papel: sempre (a perda de dados passa pela confirmação).
  const custom = addColumn(base)[base.length];
  assert.equal(isColumnRemovable(custom, saved), true);
  assert.equal(canRemoveColumn({ role: 'price' }), false);
  assert.equal(canRemoveColumn({ role: null }), true);
});

test('isRoleHidden: table:false esconde o papel em qualquer categoria', () => {
  // Categoria do fórum sem columnDefs gravadas: derivadas, tudo visível.
  const forum = {
    columnDefs: deriveColumnDefs(['Item', 'Tier', 'Custo', 'Efeito']),
  };
  assert.equal(isRoleHidden(forum, 'tier'), false);
  assert.equal(isRoleHidden(forum, 'price'), false);
  assert.equal(isRoleHidden(forum, 'damage', 'ac'), false);
  const hidden = {
    columnDefs: forum.columnDefs.map((d) =>
      d.role === 'price' || d.role === 'tier' ? { ...d, table: false } : d
    ),
  };
  assert.equal(isRoleHidden(hidden, 'price'), true);
  assert.equal(isRoleHidden(hidden, 'tier'), true);
  assert.equal(isRoleHidden(hidden, 'effects'), false);
  // Sem coluna do papel não há o que esconder.
  assert.equal(isRoleHidden(hidden, 'damage', 'ac'), false);
});

test('asLink só aceita http(s): javascript:/data: recusados', () => {
  const link: IColumnDef = {
    ...defaultNewCategoryDefs()[0],
    id: 'site',
    label: 'Site',
    role: null,
    type: 'text',
    asLink: true,
    required: false,
  };
  const run = (value: unknown) => cleanCells([link], { site: value });
  assert.deepEqual(run('https://a.com/x?y=1').cells, {
    site: 'https://a.com/x?y=1',
  });
  assert.deepEqual(run('  HTTP://a.com ').cells, { site: 'HTTP://a.com' });
  for (const bad of [
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'data:text/html,<b>x</b>',
    '\u0001https://a.com',
    'https://a.com/ b',
    'ftp://a.com',
    'a.com',
    `https://a.com/${'x'.repeat(300)}`,
  ]) {
    const res = run(bad);
    assert.equal(res.errors.length, 1, bad);
    assert.match(
      res.errors[0].message,
      /Informe um endereço que comece com http:\/\/ ou https:\/\/|300 caracteres/
    );
    assert.deepEqual(res.cells, {}, bad);
  }
  assert.deepEqual(run('').cells, {});
  assert.equal(run('').errors.length, 0);
  // Texto sem asLink continua livre.
  const plain = { ...link, asLink: undefined };
  assert.equal(cleanCells([plain], { site: 'javascript:x' }).errors.length, 0);
});

test('só inventário: dano/CA/equipar exigem coluna com papel', () => {
  const base = defaultNewCategoryDefs();
  assert.deepEqual(unsupportedItemKeys(base).sort(), [
    'armor',
    'armorRaw',
    'damageRaw',
    'slots',
    'twoHanded',
    'weapon',
  ]);
  const withDamage = addRoleColumn(base, 'damage');
  assert.deepEqual(unsupportedItemKeys(withDamage).sort(), [
    'armor',
    'armorRaw',
  ]);
  const kinds = allowedItemKinds(base);
  assert.ok(!kinds.includes('weapon') && !kinds.includes('armor'));
  assert.ok(!kinds.includes('gear') && kinds.includes('misc'));
  assert.ok(allowedItemKinds(withDamage).includes('weapon'));
  assert.ok(!allowedItemKinds(withDamage).includes('armor'));
  const own = { isApp: true, hasStoredColumnDefs: true, columnDefs: base };
  assert.ok(!kindsOfCategory(own).includes('weapon'));
  assert.equal(defaultKindOf({ ...own, kind: 'weapon' }), 'misc');
  assert.equal(defaultKindOf({ ...own, kind: 'consumable' }), 'consumable');
  // Fórum: todos os tipos.
  const forum = { ...own, isApp: false, hasStoredColumnDefs: false };
  assert.ok(kindsOfCategory(forum).includes('weapon'));
});

test('o construtor não oferece os papéis do formato novo', () => {
  for (const role of V2_ONLY_ROLES) {
    assert.ok(ROLES_ALL.includes(role), role);
    assert.ok(!BUILDER_ROLES.includes(role), role);
  }
  assert.equal(BUILDER_ROLES.length, ROLES_ALL.length - V2_ONLY_ROLES.length);
  assert.deepEqual(
    BUILDER_ROLES,
    ROLES_ALL.filter((r) => !V2_ONLY_ROLES.includes(r))
  );
  // O seletor "Ligar a um campo do sistema" usa BUILDER_ROLES: só os antigos.
  const offered = freeRoles(defaultNewCategoryDefs(), BUILDER_ROLES);
  for (const role of V2_ONLY_ROLES) assert.ok(!offered.includes(role), role);
  assert.ok(offered.includes('tier') && !offered.includes('name'));
});

test('categoria com coluna de papel novo (de um import futuro) não quebra', () => {
  const defs = [
    ...defaultNewCategoryDefs(),
    {
      id: 'alcance',
      label: 'Alcance',
      role: 'range' as const,
      type: 'text' as const,
      required: false,
      table: true,
      sortable: true,
      filterable: false,
      searchable: true,
    },
    {
      id: 'imagem',
      label: 'Imagem',
      role: 'image' as const,
      type: 'text' as const,
      required: false,
      table: true,
      sortable: false,
      filterable: false,
      searchable: false,
    },
  ];
  const clean = cleanColumnDefs(defs);
  assert.ok(clean.ok);
  const stored = columnDefsOf({ columnDefs: defs, columns: [] });
  assert.deepEqual(
    stored.map((d) => d.role),
    ['name', 'price', 'range', 'image']
  );
  // O construtor mostra a coluna (papel travado) e não a oferece de novo.
  assert.ok(!canRemoveColumn(stored[2]));
  assert.ok(!freeRoles(stored, BUILDER_ROLES).includes('range'));
  // A tabela e o detalhe leem as colunas sem papel e as de papel do formato
  // novo (o importador espelha o valor em `extra[id]`); a imagem vai para o
  // ícone do item, não vira coluna. Nada lança.
  const view = {
    isApp: true,
    hasStoredColumnDefs: true,
    columnDefs: stored,
    columns: [],
  };
  assert.deepEqual(
    customColumnsOf(view).map((c) => c.key),
    ['alcance']
  );
  assert.doesNotThrow(() => isRoleHidden(view, 'range', 'image'));
  assert.doesNotThrow(() => unsupportedItemKeys(stored));
  assert.doesNotThrow(() => allowedItemKinds(stored));
});

test('nameColumnIndex: legado é sempre a coluna 0; o formato novo procura', () => {
  // Legado (sem coluna de imagem): a primeira, qualquer que seja o título.
  assert.equal(nameColumnIndex(['Categoria', 'Nome', 'Custo']), 0);
  assert.equal(nameColumnIndex(['Tipo', 'Custo']), 0);
  assert.equal(nameColumnIndex([]), 0);
  // Formato novo: o cabeçalho de nome, senão a primeira que não é imagem.
  assert.equal(nameColumnIndex(['Imagem', 'Categoria', 'Equipamento']), 2);
  assert.equal(nameColumnIndex(['Imagem', 'Categoria', 'Valor']), 1);
  assert.equal(nameColumnIndex(['Imagem']), 0);
});

test('cleanColumnDefs fromClient: papel do formato novo só em coluna já salva', () => {
  const range = def({
    id: 'alcance',
    label: 'Alcance',
    role: 'range',
    type: 'text',
  });
  const input = [NAME, range];
  // Sem fromClient (importador, inferência, derivação): livre.
  assert.equal(cleanColumnDefs(input).ok, true);
  for (const role of V2_ONLY_ROLES) {
    const type = role === 'packSize' ? 'number' : 'text';
    const one = def({ id: 'novo', label: 'Novo', role, type });
    assert.equal(cleanColumnDefs([NAME, one]).ok, true, role);
    const blocked = cleanColumnDefs([NAME, one], { fromClient: true });
    assert.equal(blocked.ok, false, role);
    assert.match(errs(blocked), /ainda não está disponível/);
  }
  // Do cliente, coluna nova com papel do formato novo é recusada...
  assert.equal(cleanColumnDefs(input, { fromClient: true }).ok, false);
  assert.equal(
    cleanColumnDefs(input, { fromClient: true, existing: [NAME] }).ok,
    false
  );
  // ...e a já salva (mesmo id e mesmo papel) volta sem erro, até renomeada.
  assert.equal(
    cleanColumnDefs(input, { fromClient: true, existing: [NAME, range] }).ok,
    true
  );
  assert.equal(
    cleanColumnDefs([NAME, { ...range, label: 'Distância' }], {
      fromClient: true,
      existing: [NAME, range],
    }).ok,
    true
  );
  // Mesmo id com outro papel não conta como a mesma coluna.
  assert.equal(
    cleanColumnDefs([NAME, { ...range, role: 'properties' }], {
      fromClient: true,
      existing: [NAME, range],
    }).ok,
    false
  );
  // Papéis comuns seguem livres do cliente.
  assert.equal(
    cleanColumnDefs([NAME, def({ id: 'p', role: 'price', type: 'gil' })], {
      fromClient: true,
    }).ok,
    true
  );
  assert.throws(
    () =>
      cleanNewCategoryInput({
        name: 'X',
        shop: 't24',
        kind: 'misc',
        columnDefs: input,
      }),
    /ainda não está disponível/
  );
  // O que o importador deriva continua valendo.
  const derived = deriveColumnDefs(['Imagem', 'Nome', 'Alcance']);
  assert.equal(derived.find((d) => d.role === 'range')?.label, 'Alcance');
  assert.equal(cleanColumnDefs(derived).ok, true);
});

test('Detail: campo tipado some só quando a coluna com papel tem valor', () => {
  const range = def({ id: 'alcance', label: 'Alcance', role: 'range' });
  const packSize = def({
    id: 'porCompra',
    label: 'Por compra',
    role: 'packSize',
    type: 'number',
  });
  const legacy = [
    { key: 'tiros', label: 'Tiros', def: def({ id: 'tiros', label: 'Tiros' }) },
  ];
  const withRange = [{ key: range.id, label: range.label, def: range }];
  const withPack = [{ key: packSize.id, label: packSize.label, def: packSize }];

  // Célula vazia: o tipado continua aparecendo.
  assert.equal(roleCellShown(withRange, {}, 'range'), false);
  assert.equal(roleCellShown(withRange, { alcance: '' }, 'range'), false);
  assert.equal(roleCellShown(withPack, {}, 'packSize'), false);
  // Célula com valor (0 também conta): a coluna mostra, o tipado some.
  assert.equal(roleCellShown(withRange, { alcance: '9 m' }, 'range'), true);
  assert.equal(roleCellShown(withPack, { porCompra: 10 }, 'packSize'), true);
  assert.equal(roleCellShown(withPack, { porCompra: 0 }, 'packSize'), true);
  // Herança de Object.prototype não conta como valor (chave de coluna herdada).
  const inherited = [{ key: 'constructor', label: 'Alcance', def: range }];
  assert.equal(roleCellShown(inherited, {}, 'range'), false);
  // Categoria legada, sem papéis: inalterada (nenhum papel encontrado).
  assert.equal(roleCellShown(legacy, { tiros: '3' }, 'range'), false);
  assert.equal(roleCellShown(legacy, { tiros: '3' }, 'packSize'), false);
});

if (failed) {
  console.error(`${failed} falhou`);
  process.exit(1);
}
