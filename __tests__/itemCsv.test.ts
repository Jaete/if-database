/** Leitor de CSV dos itens e casamentos puros. `npm run test:item-csv`. */
import assert from 'node:assert/strict';
import {
  decodeCsvBytes,
  parseCsv,
  detectSingleShape,
  matchHeadersToDefs,
  guessCategoryColumn,
  matchCategoryValue,
  csvNameIndex,
  type ICsvCategory,
} from '../lib/itemCsv';
import type { IColumnDef } from '../lib/itemColumns';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const def = (id: string, label: string, extra: Partial<IColumnDef> = {}) =>
  ({
    id,
    label,
    role: null,
    type: 'text',
    required: false,
    table: true,
    sortable: true,
    filterable: true,
    searchable: true,
    ...extra,
  }) as IColumnDef;

const cats: ICsvCategory[] = [
  { key: 't17:espadas', name: 'Espadas', slug: 'espadas' },
  { key: 't17:armaduras', name: 'Armaduras', slug: 'armaduras' },
  { key: 't17:pocoes', name: 'Poções', slug: 'pocoes' },
  { key: 't17:arcos-curtos', name: 'Arcos Curtos' },
  { key: 't17:arcos-longos', name: 'Arcos Longos' },
  { key: 'app:secreta', name: 'Secreta', offShop: true },
];

test('aspas, "" e quebra de linha em célula', () => {
  const r = parseCsv('Nome;Descrição\n"A;B";"diz ""oi""\nlinha 2"\n');
  assert.equal(r.error, undefined);
  assert.deepEqual(r.grid, [
    ['Nome', 'Descrição'],
    ['A;B', 'diz "oi"\nlinha 2'],
  ]);
});

test('CRLF, linhas vazias no fim e BOM', () => {
  const r = parseCsv('\uFEFFNome;Preço\r\nEspada;10\r\n\r\n\r\n');
  assert.deepEqual(r.grid, [
    ['Nome', 'Preço'],
    ['Espada', '10'],
  ]);
});

test('separadores ; , tab e "1,5kg"', () => {
  assert.equal(parseCsv('a;b\n1;2').delimiter, ';');
  assert.equal(parseCsv('a,b\n1,2').delimiter, ',');
  assert.equal(parseCsv('a\tb\n1\t2').delimiter, '\t');
  const r = parseCsv('Nome;Peso\nEspada;1,5kg\nArco;2,5kg');
  assert.equal(r.delimiter, ';');
  assert.deepEqual(r.grid[1], ['Espada', '1,5kg']);
  assert.equal(parseCsv('a,b\n"x;y;z",2').delimiter, ',');
  assert.equal(parseCsv('a;b', { delimiter: ',' }).grid[0][0], 'a;b');
});

test('cp1252 e UTF-8', () => {
  const cp = Uint8Array.from([
    0x45, 0x73, 0x70, 0x61, 0x64, 0x61, 0x20, 0xc1, 0x63, 0x69, 0x64, 0x61,
  ]);
  assert.equal(decodeCsvBytes(cp), 'Espada Ácida');
  const utf = new TextEncoder().encode('\uFEFFEspada Ácida');
  assert.equal(decodeCsvBytes(utf), 'Espada Ácida');
});

test('limites', () => {
  assert.match(parseCsv('a'.repeat(1024 * 1024 + 1)).error ?? '', /1 MB/);
  const many = 'n\n' + Array.from({ length: 501 }, (_, i) => i).join('\n');
  assert.match(parseCsv(many).error ?? '', /500/);
  const ok = 'n\n' + Array.from({ length: 500 }, (_, i) => i + 1).join('\n');
  assert.equal(parseCsv(ok).error, undefined);
  const cols = Array.from({ length: 32 }, (_, i) => `c${i}`).join(';');
  assert.match(parseCsv(cols + '\n').error ?? '', /31/);
  assert.match(parseCsv(`${'h'.repeat(61)};b\n1;2`).error ?? '', /60/);
  assert.match(parseCsv(`a;b\n${'x'.repeat(4001)};2`).error ?? '', /4000/);
  assert.match(parseCsv('a;b\n"abc;2').error ?? '', /aspas/);
  assert.match(parseCsv('\n\n').error ?? '', /vazio/);
});

test('linhas irregulares geram aviso e regularizam', () => {
  const r = parseCsv('a;b;c\n1;2\n1;2;3;4\n1;2;3;');
  assert.deepEqual(r.grid, [
    ['a', 'b', 'c'],
    ['1', '2', ''],
    ['1', '2', '3'],
    ['1', '2', '3'],
  ]);
  assert.equal(r.warnings.length, 2);
  assert.match(r.warnings[0], /Linha 2/);
});

test('controles removidos; células especiais preservadas', () => {
  const r = parseCsv('a;b;c;d;e\n=;+2;-;—;@x\u0000\u0007y\tz');
  assert.deepEqual(r.grid[1], ['=', '+2', '-', '—', '@xy\tz']);
});

test('um item: vertical e horizontal', () => {
  const v = detectSingleShape(parseCsv('Nome;Espada\nPreço;10\nDano;1D8').grid);
  assert.deepEqual(v, {
    shape: 'vertical',
    headers: ['Nome', 'Preço', 'Dano'],
    row: ['Espada', '10', '1D8'],
  });
  const defs = [def('peso', 'Peso'), def('nome', 'Nome')];
  const v2 = detectSingleShape(parseCsv('Peso;2\nNome;Faca').grid, defs);
  assert.ok('shape' in v2 && v2.shape === 'vertical');
  const h = detectSingleShape(parseCsv('Nome;Preço\nEspada;10').grid);
  assert.deepEqual(h, {
    shape: 'horizontal',
    headers: ['Nome', 'Preço'],
    row: ['Espada', '10'],
  });
  const h3 = detectSingleShape(parseCsv('Nome;Preço;Dano\nEspada;10;1D8').grid);
  assert.ok('shape' in h3 && h3.shape === 'horizontal');
  const many = detectSingleShape(parseCsv('Nome;Preço\nA;1\nB;2').grid);
  assert.ok('error' in many && /Importar vários/.test(many.error));
  assert.ok('error' in detectSingleShape(parseCsv('Nome;Preço').grid));
});

test('cabeçalhos ↔ colunas', () => {
  const defs = [
    def('nome', 'Nome', { role: 'name' }),
    def('preco', 'Preço', { role: 'price' }),
    def('dano', 'Dano', { role: 'damage', forumHeader: 'Dano/Tipo' }),
    def('extra', 'Alcance Extra'),
  ];
  const m = matchHeadersToDefs(
    ['Tipo', 'Nome', 'Valor', 'dano / tipo', 'ALCANCE extra', 'Xis', 'Nome'],
    defs
  );
  assert.deepEqual(m.byIndex, [
    null,
    'nome',
    'preco',
    'dano',
    'extra',
    null,
    null,
  ]);
  assert.deepEqual(m.unmapped, [0, 5, 6]);
  const p = matchHeadersToDefs(['Preço', 'Equipamento'], defs);
  assert.deepEqual(p.byIndex, ['preco', 'nome']);
  assert.equal(csvNameIndex(['Tipo', 'Nome', 'Preço']), 1);
  assert.equal(csvNameIndex(['Equipamento', 'Preço']), 0);
  assert.equal(csvNameIndex(['Preço', 'Tipo']), 1);
});

test('categoria: exato por chave, nome, slug e plural', () => {
  for (const v of [
    't17:espadas',
    'Espadas',
    'espada',
    'ESPADAS!',
    'Poção',
    'pocoes',
    'armadura',
  ]) {
    const r = matchCategoryValue(v, cats);
    assert.equal(r.kind, 'exact', v);
  }
  const r = matchCategoryValue('Poções', cats);
  assert.ok(r.kind === 'exact' && r.category.key === 't17:pocoes');
});

test('categoria: sugestão, ambíguo, nenhum, offShop', () => {
  const s = matchCategoryValue('Espadas Longas', cats);
  assert.equal(s.kind, 'suggestion');
  assert.equal(matchCategoryValue('Armdura', cats).kind, 'suggestion');
  assert.equal(matchCategoryValue('Arcos', cats).kind, 'ambiguous');
  assert.equal(matchCategoryValue('Instrumentos', cats).kind, 'none');
  assert.equal(matchCategoryValue('', cats).kind, 'none');
  const off = matchCategoryValue('Secreta', cats);
  assert.ok(off.kind === 'none' && /loja/.test(off.reason ?? ''));
});

test('coluna de categoria', () => {
  const rows = [
    ['Espada', 'Simples'],
    ['Arco', 'Marcial'],
    ['Adaga', 'Exótica'],
  ];
  assert.equal(guessCategoryColumn(['Nome', 'Categoria'], rows, cats), null);
  assert.equal(
    guessCategoryColumn(
      ['Nome', 'Categoria'],
      [
        ['a', 'Espadas'],
        ['b', 'Armaduras'],
        ['c', 'x'],
      ],
      cats
    ),
    1
  );
  assert.equal(guessCategoryColumn(['Nome', 'Seção'], rows, cats), 1);
  assert.equal(guessCategoryColumn(['Categoria do app', 'x'], rows, cats), 0);
  assert.equal(guessCategoryColumn(['Categoria do Catálogo'], rows, cats), 0);
});

test('__proto__ como valor não polui', () => {
  const r = parseCsv('Nome;Categoria\n__proto__;constructor\n');
  assert.deepEqual(r.grid[1], ['__proto__', 'constructor']);
  assert.equal(matchCategoryValue('__proto__', cats).kind, 'none');
  assert.equal(matchCategoryValue('constructor', cats).kind, 'none');
  const m = matchHeadersToDefs(['__proto__', 'constructor'], [def('a', 'A')]);
  assert.deepEqual(m.byIndex, [null, null]);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

console.log(`\n${passed} testes passaram.`);
