/**
 * Inferência de colunas a partir das tabelas do fórum (módulo puro).
 * `npm run test:item-infer`.
 *
 * Usa as fixtures do formato novo (__tests__/fixtures/items/v2): t17 reescrito
 * pelo narrador e um recorte do t18 em obras.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  cleanColumnDefs,
  columnDefsOf,
  generateColumnId,
  type IColumnDef,
} from '../lib/itemColumns';
import {
  fixedColumnDefs,
  inferColumnDefs,
  inferColumnDefsAcross,
  inferRowsOf,
  matchOption,
  overridesFor,
  type IInferCell,
  type IInferResult,
} from '../lib/itemColumnInfer';
import {
  parseShopTopic,
  type IItemCategory,
  type IParsedItem,
} from '../services/itemTopic.service';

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

const FIXTURES = path.join(__dirname, 'fixtures', 'items');
const ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const load = (dir: string, slug: string) =>
  parseShopTopic(
    fs.readFileSync(path.join(FIXTURES, dir, `${slug}.html`), 'utf8'),
    `${ORIGIN}/${slug}`
  );

const t17 = load('v2', 't17-loja-de-armas');
const t18 = load('v2', 't18-loja-de-armaduras');

const inferOf = (
  categories: IItemCategory[],
  items: IParsedItem[]
): IInferResult => {
  const headers = categories[0].headers;
  const slugs = new Set(categories.map((c) => c.slug));
  const rows = inferRowsOf(
    headers,
    items.filter((i) => slugs.has(i.categorySlug))
  );
  return inferColumnDefs(headers, rows);
};

// As 14 categorias de armas dividem o cabeçalho: as colunas se inferem juntas,
// com todas as linhas, para as listas de opções saírem completas.
const weaponCategories = t17.categories.filter((c) => c.kind === 'weapon');
const ammoCategories = t17.categories.filter((c) => c.kind === 'ammo');
const weapons = inferOf(weaponCategories, t17.items);
const ammo = inferOf(ammoCategories, t17.items);
const byLabel = (result: IInferResult, label: string) => {
  const i = result.defs.findIndex((d) => d.label === label);
  assert.ok(i >= 0, `coluna "${label}" não existe`);
  return { def: result.defs[i], report: result.report[i] };
};
const rowsOf = (...columns: string[][]): IInferCell[][] =>
  columns[0].map((_, r) => columns.map((c) => ({ text: c[r] })));

test('as 14 categorias de armas têm o mesmo cabeçalho de 10 colunas', () => {
  for (const c of weaponCategories) {
    assert.deepEqual(c.headers, weaponCategories[0].headers);
  }
  assert.equal(weaponCategories.length, 14);
  assert.equal(weapons.defs.length, 10);
  assert.deepEqual(
    weapons.defs.map((d) => d.label),
    [
      'Imagem',
      'Nome',
      'Categoria',
      'Rank',
      'Dano',
      'Empunhadura e Propriedades',
      'Alcance',
      'Durabilidade e Peso',
      'Disponibilidade',
      'Preço',
    ]
  );
});

test('t17: papéis e tipos das armas', () => {
  const pick = (label: string) => {
    const { def } = byLabel(weapons, label);
    return [def.role, def.type];
  };
  assert.deepEqual(pick('Imagem'), ['image', 'text']);
  assert.deepEqual(pick('Nome'), ['name', 'text']);
  assert.deepEqual(pick('Categoria'), [null, 'select']);
  assert.deepEqual(pick('Rank'), ['tier', 'select']);
  assert.deepEqual(pick('Dano'), ['damage', 'text']);
  assert.deepEqual(pick('Empunhadura e Propriedades'), ['properties', 'text']);
  assert.deepEqual(pick('Alcance'), ['range', 'text']);
  assert.deepEqual(pick('Durabilidade e Peso'), [null, 'text']);
  assert.deepEqual(pick('Disponibilidade'), [null, 'select']);
  assert.deepEqual(pick('Preço'), ['price', 'gil']);
});

test('t17: opções de Rank, Categoria e Disponibilidade', () => {
  assert.deepEqual(byLabel(weapons, 'Rank').def.options, [
    'F',
    'E',
    'D',
    'C',
    'B',
    'A',
    'S',
  ]);
  assert.deepEqual(byLabel(weapons, 'Categoria').def.options, [
    'Exótica',
    'Marcial',
    'Simples',
  ]);
  assert.deepEqual(byLabel(weapons, 'Disponibilidade').def.options, [
    'Convencional',
    'Limitada',
    'Sob encomenda',
  ]);
});

test('t17: a Disponibilidade em palavras não vira o papel numérico, e o motivo vai ao relatório', () => {
  const { def, report } = byLabel(weapons, 'Disponibilidade');
  assert.equal(def.role, null);
  assert.match(report.roleWhy, /numérico/);
  assert.equal(def.id, 'disponibilidade');
  assert.equal(def.forumHeader, 'Disponibilidade');
});

test('t17: ids, cabeçalhos e ordem do fórum', () => {
  assert.deepEqual(
    weapons.defs.map((d) => d.id),
    [
      'imagem',
      'nome',
      'categoria',
      'rank',
      'dano',
      'empunhaduraEPropriedades',
      'alcance',
      'durabilidadeEPeso',
      'disponibilidade',
      'preco',
    ]
  );
  assert.deepEqual(
    weapons.defs.map((d) => d.forumHeader),
    weaponCategories[0].headers
  );
  for (const def of weapons.defs) {
    assert.equal(def.id, generateColumnId(def.label));
  }
});

test('t17: relatório com cobertura, amostras e motivos', () => {
  assert.equal(weapons.report.length, weapons.defs.length);
  for (const [i, r] of weapons.report.entries()) {
    assert.equal(r.id, weapons.defs[i].id);
    assert.equal(r.coverage.total, 144);
    assert.equal(r.coverage.filled, 144, r.label);
    assert.ok(r.samples.length >= 1 && r.samples.length <= 3, r.label);
    assert.ok(r.roleWhy.length > 0 && r.typeWhy.length > 0, r.label);
  }
  const image = byLabel(weapons, 'Imagem').report;
  assert.match(image.samples[0], /^https:\/\/2img\.net\//);
});

test('t17: alcance é papel range (texto); alcance legado nunca vira range', () => {
  assert.equal(byLabel(weapons, 'Alcance').def.role, 'range');
  const legacy = inferColumnDefs(
    ['Tipo', 'Alcance extra', 'Alcance'],
    rowsOf(['Arco', 'Funda'], ['+2m', '+1m'], ['45m', '30m'])
  );
  assert.deepEqual(
    legacy.defs.map((d) => d.role),
    ['name', null, null]
  );
  const v2 = inferColumnDefs(
    ['Imagem', 'Nome', 'Alcance extra', 'Alcance'],
    [
      [
        { text: '', img: 'https://x/a.png' },
        { text: 'Arco' },
        { text: '+2m' },
        { text: '45m' },
      ],
    ]
  );
  assert.deepEqual(
    v2.defs.map((d) => d.role),
    ['image', 'name', null, 'range']
  );
});

test('t17: munições', () => {
  const pick = (label: string) => byLabel(ammo, label);
  assert.equal(ammo.defs.length, 7);
  assert.deepEqual(
    [pick('Imagem').def.role, pick('Imagem').def.type],
    ['image', 'text']
  );
  const compat = pick('Compatibilidade').def;
  // 5 valores em 5 linhas: sem repetição, é texto.
  assert.deepEqual([compat.role, compat.type], [null, 'text']);
  assert.equal(compat.options, undefined);
  const qty = pick('Quantidade').def;
  assert.deepEqual(
    [qty.role, qty.type, qty.unit],
    ['packSize', 'number', 'unidades']
  );
  const weight = pick('Peso do Pacote').def;
  assert.deepEqual(
    [weight.role, weight.type, weight.unit],
    [null, 'number', 'g']
  );
  assert.deepEqual(
    [pick('Disponibilidade').def.type, pick('Preço').def.role],
    // Uma opção só ("Convencional" nas 5 linhas): sem irmãs, é texto.
    ['text', 'price']
  );
});

test('t18: CA, FOR, Peso, Valor e Cobertura', () => {
  const med = t18.categories.find((c) => c.name === 'Armaduras Médias');
  assert.ok(med);
  const r = inferOf([med], t18.items);
  const pick = (label: string) => {
    const { def } = byLabel(r, label);
    return [def.role, def.type, def.unit ?? null];
  };
  assert.deepEqual(pick('Equipamento'), ['name', 'text', null]);
  assert.deepEqual(pick('Rank'), ['tier', 'select', null]);
  assert.deepEqual(pick('CA'), ['ac', 'text', null]);
  assert.deepEqual(pick('FOR'), [null, 'number', null]);
  assert.deepEqual(pick('Peso'), [null, 'number', 'kg']);
  assert.deepEqual(pick('Valor'), ['price', 'gil', null]);
  assert.deepEqual(pick('Disponibilidade'), [null, 'select', null]);
  const helm = t18.categories.find((c) => c.name.startsWith('Elmos'));
  assert.ok(helm);
  const h = inferOf([helm], t18.items);
  assert.deepEqual(byLabel(h, 'Cobertura').def.type, 'select');
  assert.equal(h.defs.filter((d) => d.role === 'ac').length, 0);
});

test('o resultado sempre passa em cleanColumnDefs (todas as categorias lidas)', () => {
  const sources = [
    t17,
    t18,
    load('', 't17-loja-de-armas'),
    load('', 't18-loja-de-armaduras'),
    load('', 't20-loja-de-itens'),
    load('', 't24-lojas-diversas'),
    load('', 't53-livraria'),
  ];
  let checked = 0;
  for (const source of sources) {
    for (const category of source.categories) {
      const items = source.items.filter(
        (i) => i.categorySlug === category.slug && i.topic === category.topic
      );
      if (!category.headers.length) continue;
      const result = inferColumnDefs(
        category.headers,
        inferRowsOf(category.headers, items)
      );
      const clean = cleanColumnDefs(result.defs);
      assert.ok(clean.ok, `${category.name}: ${clean.ok ? '' : clean.errors}`);
      assert.deepEqual(clean.ok && clean.defs, result.defs, category.name);
      assert.equal(
        new Set(result.defs.map((d) => d.id)).size,
        result.defs.length
      );
      checked += 1;
    }
  }
  // 15 + 6 do formato novo e 34 categorias com tabela nas 5 lojas antigas.
  assert.equal(checked, 55);
});

test('ids estáveis em duas execuções', () => {
  const again = inferOf(weaponCategories, t17.items);
  assert.deepEqual(again, weapons);
});

test('papel só vale se os dados servem', () => {
  const run = (header: string, values: string[]) =>
    inferColumnDefs(
      ['Imagem', 'Nome', header],
      values.map((v, i) => [
        { text: '', img: `https://x/${i}.png` },
        { text: `Item ${i}` },
        { text: v },
      ])
    );
  // Preço com palavra: coluna própria.
  const price = run('Preço', ['10 Gil', 'sob consulta', '30 Gil']);
  assert.equal(price.defs[2].role, null);
  assert.match(price.report[2].roleWhy, /preço/);
  // Rank com letras fora de F–S.
  assert.equal(run('Rank', ['F', 'Z', 'A']).defs[2].role, null);
  // Rank numérico: papel tier como número.
  const numeric = run('Rank', ['1', '2', '8']).defs[2];
  assert.deepEqual([numeric.role, numeric.type], ['tier', 'number']);
  // Disponibilidade em % é o papel numérico.
  const pct = run('Disponibilidade', ['100%', '50 %', '0%']).defs[2];
  assert.deepEqual(
    [pct.role, pct.type, pct.unit],
    ['availability', 'number', '%']
  );
  assert.equal(run('Disponibilidade', ['150%', '1%', '2%']).defs[2].role, null);
  // Quantidade sem unidade comum.
  assert.equal(
    run('Quantidade', ['20 unidades', '10 caixas']).defs[2].role,
    null
  );
  // Imagem que traz texto.
  const img = inferColumnDefs(
    ['Imagem', 'Nome'],
    [[{ text: 'foto', img: 'https://x/a.png' }, { text: 'A' }]]
  );
  assert.equal(img.defs[0].role, null);
  // Coluna sem dados: só papéis de texto, nunca os que precisam de dado.
  const empty = inferColumnDefs(
    ['Nome', 'Preço', 'Dano'],
    rowsOf(['A', 'B'], ['', '—'], ['', ''])
  );
  assert.deepEqual(
    empty.defs.map((d) => [d.role, d.type]),
    [
      ['name', 'text'],
      [null, 'text'],
      ['damage', 'text'],
    ]
  );
});

test('tipo por dados: número, unidade g/kg, lista, texto e texto longo', () => {
  const run = (values: string[], count = values.length) =>
    inferColumnDefs(
      ['Nome', 'Coluna'],
      values.map((v, i) => [{ text: `Item ${i % count}` }, { text: v }])
    ).defs[1];
  assert.equal(run(['1', '2,5', '1.200']).type, 'number');
  const kg = run(['4 kg', '0,3 kg', '10 kg']);
  assert.deepEqual([kg.type, kg.unit], ['number', 'kg']);
  assert.equal(run(['4 kg', '600 g']).type, 'text');
  assert.equal(run(['10 | 500gr', '12 | 1,5kg']).type, 'text');
  // Lista: sem dígitos e com repetição, ou poucos valores.
  const list = run(['A', 'B', 'A', 'B', 'C', 'A', 'B', 'C', 'D', 'E']);
  assert.equal(list.type, 'select');
  assert.equal(run(['x1', 'x2', 'x1']).type, 'text');
  const many = run(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
  assert.equal(many.type, 'text');
  assert.equal(
    run(['Uma frase longa. Outra.', 'Outra frase, bem diferente.']).type,
    'text'
  );
  const long = run(['x'.repeat(400), 'y']);
  assert.equal(long.type, 'longtext');
});

test('lista: maiúsculas e minúsculas unificadas pela grafia mais frequente', () => {
  const r = inferColumnDefs(
    ['Nome', 'Disponibilidade'],
    rowsOf(
      ['A', 'B', 'C', 'D', 'E', 'F'],
      [
        'Limitada',
        'limitada',
        'Limitada',
        'Convencional',
        'convencional',
        'convencional',
      ]
    )
  );
  assert.deepEqual(r.defs[1].options, ['convencional', 'Limitada']);
  assert.match(r.report[1].warnings.join(' '), /unificadas/);
  assert.equal(matchOption(r.defs[1].options ?? [], 'LIMITADA'), 'Limitada');
  assert.equal(matchOption(r.defs[1].options ?? [], 'outra'), null);
});

test('papéis repetidos e o limite de 30 colunas', () => {
  const dup = inferColumnDefs(
    ['Nome', 'Preço', 'Valor'],
    rowsOf(['A'], ['10 Gil'], ['20 Gil'])
  );
  assert.deepEqual(
    dup.defs.map((d) => d.role),
    ['name', 'price', null]
  );
  assert.match(dup.report[2].roleWhy, /já está/);
  const headers = ['Nome', ...Array.from({ length: 34 }, (_, i) => `Col ${i}`)];
  const wide = inferColumnDefs(headers, rowsOf(headers.map(() => 'x')));
  assert.equal(wide.defs.length, 30);
  assert.equal(wide.report.length, 35);
  assert.equal(wide.report[34].id, null);
  assert.ok(cleanColumnDefs(wide.defs).ok);
});

test('o nome não precisa ser a primeira coluna', () => {
  const r = inferColumnDefs(
    ['Imagem', 'Categoria', 'Equipamento', 'Valor'],
    [
      [
        { text: '', img: 'https://x/a.png' },
        { text: 'Leve' },
        { text: 'Gibão' },
        { text: '10 Gil' },
      ],
    ]
  );
  assert.deepEqual(
    r.defs.map((d) => d.role),
    ['image', null, 'name', 'price']
  );
  assert.ok(cleanColumnDefs(r.defs).ok);
});

test('casos conhecidos: grimórios (t53) e kits (t24)', () => {
  const grimoire = fixedColumnDefs('t53', 'grimoire');
  assert.ok(grimoire);
  assert.deepEqual(
    grimoire.map((d) => [d.label, d.role, d.type]),
    [
      ['Nome', 'name', 'text'],
      ['Preço', 'price', 'gil'],
      ['Feitiços', 'contents', 'longtext'],
    ]
  );
  assert.ok(cleanColumnDefs(grimoire).ok);
  assert.equal(fixedColumnDefs('t24', 'kit'), null);

  const overrides = overridesFor('t24', 'kit');
  assert.ok(overrides);
  const kits = inferColumnDefs(
    ['Kit', 'Conteúdo', 'Preço'],
    rowsOf(
      ['Kit A', 'Kit B'],
      ['Corda, tocha', 'Barraca'],
      ['10 Gil', '20 Gil']
    ),
    { overrides }
  );
  assert.deepEqual(
    kits.defs.map((d) => [d.label, d.role, d.type]),
    [
      ['Kit', 'name', 'text'],
      ['Conteúdo', 'description', 'longtext'],
      ['Preço', 'price', 'gil'],
    ]
  );
  assert.ok(cleanColumnDefs(kits.defs).ok);
  assert.equal(overridesFor('t17', 'weapon'), undefined);
});

test('o legado segue pela derivação: as 35 categorias continuam sem imagem/alcance', () => {
  const defs = columnDefsOf({
    columns: ['Tipo', 'Categoria', 'Custo', 'Alcance', 'Dano', 'Tiros'],
  });
  assert.deepEqual(
    defs.map((d: IColumnDef) => d.role),
    ['name', null, 'price', null, 'damage', null]
  );
});

// ─── Irmãs, repetição real, ordem canônica e limite de colunas ──────────────

const t17Tables = (reverseRows = false) =>
  weaponCategories.map((c) => {
    const rows = inferRowsOf(
      c.headers,
      t17.items.filter((i) => i.categorySlug === c.slug)
    );
    return {
      headers: c.headers,
      rows: reverseRows ? [...rows].reverse() : rows,
    };
  });

test('irmãs: as 14 categorias de armas saem com as mesmas colunas e opções', () => {
  const each = inferColumnDefsAcross(t17Tables());
  assert.equal(each.length, 14);
  for (const r of each) {
    assert.deepEqual(r.defs, each[0].defs);
    assert.deepEqual(byLabel(r, 'Categoria').def.options, [
      'Exótica',
      'Marcial',
      'Simples',
    ]);
    assert.deepEqual(byLabel(r, 'Disponibilidade').def.options, [
      'Convencional',
      'Limitada',
      'Sob encomenda',
    ]);
    assert.equal(byLabel(r, 'Categoria').def.type, 'select');
  }
  // E iguais ao que sai juntando as linhas de todas.
  assert.deepEqual(each[0].defs, weapons.defs);
  // Cada relatório conta as linhas da própria categoria.
  assert.ok(each[0].report[0].coverage.total < 144);
});

test('sozinha, a mesma tabela infere por si; com irmãs, a opção única vira lista', () => {
  const only = (v: string[]) => rowsOf(['A', 'B', 'C'].slice(0, v.length), v);
  const alone = inferColumnDefs(['Nome', 'Cat'], only(['Simples', 'Simples']));
  assert.equal(alone.defs[1].type, 'text');
  const [a, b] = inferColumnDefsAcross([
    { headers: ['Nome', 'Cat'], rows: only(['Simples', 'Simples']) },
    { headers: ['Nome', 'Cat'], rows: only(['Marcial', 'Marcial']) },
  ]);
  for (const r of [a, b]) {
    assert.deepEqual(
      [r.defs[1].type, r.defs[1].options],
      ['select', ['Marcial', 'Simples']]
    );
  }
  // Cabeçalho diferente não é irmã.
  const [c, d] = inferColumnDefsAcross([
    { headers: ['Nome', 'Cat'], rows: only(['Simples', 'Simples']) },
    { headers: ['Nome', 'Outra'], rows: only(['Marcial', 'Marcial']) },
  ]);
  assert.equal(c.defs[1].type, 'text');
  assert.equal(d.defs[1].type, 'text');
});

test('select exige repetição real', () => {
  const type = (values: string[]) =>
    inferColumnDefs(
      ['Nome', 'Col'],
      values.map((v, i) => [{ text: `I${i}` }, { text: v }])
    ).defs[1];
  // 5 valores em 5 linhas: texto.
  assert.equal(
    type(['Arco', 'Besta', 'Funda', 'Pistola', 'Rifle']).type,
    'text'
  );
  // 2 valores em 3 linhas (poucos valores, alguma repetição): lista.
  assert.equal(type(['A', 'A', 'B']).type, 'select');
  // 2 valores em 2 linhas: nada se repete.
  assert.equal(type(['A', 'B']).type, 'text');
  // 4 valores em 5 linhas: média abaixo de 2: texto.
  assert.equal(type(['A', 'A', 'B', 'C', 'D']).type, 'text');
  // 4 valores em 8 linhas: média 2: lista.
  assert.equal(type(['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D']).type, 'select');
  // Um valor só nunca é lista.
  assert.equal(type(['A', 'A', 'A']).type, 'text');
});

test('opções em ordem canônica, com desempate de caixa determinístico', () => {
  const values = ['b', 'B', 'a', 'a', 'c', 'c', 'B', 'b'];
  const run = (vs: string[]) =>
    inferColumnDefs(
      ['Nome', 'Col'],
      vs.map((v, i) => [{ text: `I${i}` }, { text: v }])
    );
  const r = run(values);
  // "b" e "B" empatam (2 a 2): vale a primeira na ordem alfabética.
  assert.deepEqual(r.defs[1].options, ['a', 'b', 'c']);
  assert.deepEqual(run([...values].reverse()).defs[1].options, ['a', 'b', 'c']);
  // Mais frequente vence o empate.
  const win = run(['B', 'B', 'b', 'a', 'a', 'a']);
  assert.deepEqual(win.defs[1].options, ['a', 'B']);
  // Acentos na ordem do português.
  const acc = run(['Zeta', 'Zeta', 'Éter', 'Éter', 'Alfa', 'Alfa']);
  assert.deepEqual(acc.defs[1].options, ['Alfa', 'Éter', 'Zeta']);
});

test('determinismo: embaralhar as linhas não muda ids, tipo, papel, unidade nem opções', () => {
  const shuffled = (n: number) => {
    const tables = t17Tables();
    return tables.map((t) => {
      const rows = [...t.rows];
      // Embaralhamento determinístico (LCG), diferente a cada n.
      let seed = 12345 + n;
      for (let i = rows.length - 1; i > 0; i -= 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const j = seed % (i + 1);
        [rows[i], rows[j]] = [rows[j], rows[i]];
      }
      return { headers: t.headers, rows };
    });
  };
  const base = inferColumnDefsAcross(t17Tables());
  for (const n of [1, 2, 3]) {
    const other = inferColumnDefsAcross(shuffled(n));
    other.forEach((r, i) => assert.deepEqual(r.defs, base[i].defs));
  }
  assert.deepEqual(
    inferColumnDefsAcross(t17Tables(true)).map((r) => r.defs),
    base.map((r) => r.defs)
  );
});

test('além de 30 colunas, a coluna do nome nunca sai', () => {
  const headers = [
    ...Array.from({ length: 33 }, (_, i) => `Col ${i}`),
    'Imagem',
    'Nome',
  ];
  const rows = [
    headers.map((h) =>
      h === 'Imagem'
        ? { text: '', img: 'https://x/a.png' }
        : { text: h === 'Nome' ? 'Gibão' : 'x' }
    ),
  ];
  const r = inferColumnDefs(headers, rows);
  assert.equal(r.defs.length, 30);
  assert.equal(r.report.length, headers.length);
  assert.equal(r.defs.filter((d) => d.role === 'name').length, 1);
  assert.ok(cleanColumnDefs(r.defs).ok);
  const nameReport = r.report.find((x) => x.role === 'name');
  assert.ok(nameReport?.id);
  assert.match(nameReport.warnings.join(' '), /além de 30/);
  assert.equal(
    r.report.filter((x) => x.id === null).length,
    headers.length - 30
  );
  // A ordem da tabela se mantém entre as que ficaram.
  const labels = r.defs.map((d) => d.label);
  assert.equal(labels.at(-1), 'Nome');
});

const allTables = (reverseRows = false, order: number[] | null = null) => {
  const cats = [...weaponCategories, ...ammoCategories];
  const tables = cats.map((c) => {
    const rows = inferRowsOf(
      c.headers,
      t17.items.filter((i) => i.categorySlug === c.slug)
    );
    return {
      headers: c.headers,
      rows: reverseRows ? [...rows].reverse() : rows,
    };
  });
  return order ? order.map((i) => tables[i]) : tables;
};

test('t17: a Disponibilidade de Munições herda a lista das armas', () => {
  const tables = allTables();
  const last = tables.length - 1;
  const result = inferColumnDefsAcross(tables);
  const avail = byLabel(result[last], 'Disponibilidade').def;
  assert.equal(avail.type, 'select');
  assert.deepEqual(avail.options, [
    'Convencional',
    'Limitada',
    'Sob encomenda',
  ]);
  assert.equal(avail.filterable, true);
  // Quem não repete (5 valores em 5 linhas) segue texto.
  assert.equal(byLabel(result[last], 'Compatibilidade').def.type, 'text');
  assert.ok(cleanColumnDefs(result[last].defs).ok);
  // Sozinha, sem as armas, continua texto.
  assert.equal(
    byLabel(inferColumnDefsAcross([tables[last]])[0], 'Disponibilidade').def
      .type,
    'text'
  );
  // Determinismo: ordem das tabelas e das linhas.
  const order = tables.map((_, i) => i).reverse();
  const shuffled = inferColumnDefsAcross(allTables(true, order));
  const reversedBack = [...shuffled].reverse();
  reversedBack.forEach((r, i) => assert.deepEqual(r.defs, result[i].defs));
});

test('herdar a lista só vale quando o valor está nas opções', () => {
  const rows = (v: string[]) =>
    v.map((t, i) => [{ text: `I${i}` }, { text: t }]);
  const lists = { headers: ['Nome', 'Disp'], rows: rows(['A', 'A', 'B']) };
  const cases: [string[], string][] = [
    [['A', 'A'], 'select'],
    [['a', 'a'], 'select'],
    [['C', 'C'], 'text'],
    [['A', 'C'], 'text'],
  ];
  // Cabeçalho diferente (não são irmãs), mesmo rótulo normalizado.
  for (const [values, type] of cases) {
    const [, other] = inferColumnDefsAcross([
      lists,
      { headers: ['Item', 'Disp'], rows: rows(values) },
    ]);
    assert.equal(other.defs[1].type, type, values.join());
  }
});

test('coluna Imagem com células vazias ainda é o papel image (formato novo)', () => {
  const empty = (images: (string | undefined)[], extra = '') =>
    inferColumnDefs(
      ['Imagem', 'Equipamento', 'Peso'],
      images.map((img, i) => [
        img ? { text: '', img } : { text: extra },
        { text: `Bota ${i}` },
        { text: '1 kg' },
      ])
    );
  const none = empty([undefined, undefined]);
  assert.equal(none.defs[0].role, 'image');
  assert.equal(none.defs[0].sortable, false);
  assert.equal(empty([undefined, 'https://x/a.png']).defs[0].role, 'image');
  // Texto no lugar da imagem tira o papel.
  assert.equal(empty([undefined], 'foto').defs[0].role, null);
  assert.ok(cleanColumnDefs(none.defs).ok);
  // O legado (sem cabeçalho Imagem) não muda.
  assert.equal(
    inferColumnDefs(['Nome', 'Peso'], [[{ text: 'A' }, { text: '1 kg' }]]).defs
      .length,
    2
  );
});

if (failed) {
  console.error(`\n${failed} teste(s) falharam.`);
  process.exit(1);
}
console.log('\nOK');
