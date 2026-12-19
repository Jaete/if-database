/**
 * Colunas no importador (fase 1): plano de `columnDefs` por categoria, `extra`
 * convertido a partir das células e a prévia legível. Módulo puro, com as
 * fixtures do formato novo. `npm run test:item-import`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { cleanColumnDefs } from '../lib/itemColumns';
import {
  columnsReportOf,
  extraOf,
  formatColumnsPreview,
  hasImageRole,
  planCategoryColumns,
} from '../lib/itemImportColumns';
import { customColumnsOf, extraColumnsOf } from '../lib/itemCatalog';
import {
  parseShopTopic,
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
const plans = planCategoryColumns(t17.categories, t17.items);
const plan = (slug: string) => {
  const p = plans.get(`t17:${slug}`);
  assert.ok(p, slug);
  return p;
};
const itemOf = (name: string): IParsedItem => {
  const item = t17.items.find((i) => i.name === name);
  assert.ok(item, name);
  return item;
};

test('uma categoria por tabela do t17, sem o prefixo "NN. " no nome e no slug', () => {
  assert.equal(t17.categories.length, 15);
  assert.equal(plans.size, 15);
  for (const c of t17.categories) {
    assert.ok(!/^\d+\.\s*/.test(c.name), c.name);
    assert.ok(!/^\d/.test(c.slug), c.slug);
  }
  assert.ok(plans.has('t17:adagas-e-facas'));
  assert.ok(plans.has('t17:municoes'));
});

test('as colunas inferidas passam na validação e seguem a ordem da tabela', () => {
  for (const p of plans.values()) {
    assert.ok(cleanColumnDefs(p.defs).ok, p.key);
    assert.deepEqual(
      p.defs.map((d) => d.label),
      t17.categories.find((c) => `t17:${c.slug}` === p.key)?.headers
    );
  }
});

test('armas: papéis, tipos e opções (iguais em todas as categorias irmãs)', () => {
  const rows = (slug: string) =>
    plan(slug).defs.map((d) => [d.label, d.role, d.type]);
  assert.deepEqual(rows('adagas-e-facas'), [
    ['Imagem', 'image', 'text'],
    ['Nome', 'name', 'text'],
    ['Categoria', null, 'select'],
    ['Rank', 'tier', 'select'],
    ['Dano', 'damage', 'text'],
    ['Empunhadura e Propriedades', 'properties', 'text'],
    ['Alcance', 'range', 'text'],
    ['Durabilidade e Peso', null, 'text'],
    ['Disponibilidade', null, 'select'],
    ['Preço', 'price', 'gil'],
  ]);
  const options = (slug: string, id: string) =>
    plan(slug).defs.find((d) => d.id === id)?.options;
  assert.deepEqual(options('espadas', 'categoria'), [
    'Exótica',
    'Marcial',
    'Simples',
  ]);
  assert.deepEqual(
    options('arcos', 'disponibilidade'),
    options('adagas-e-facas', 'disponibilidade')
  );
  // O papel availability continua numérico: palavras ficam em coluna própria.
  assert.ok(
    [...plans.values()].every((p) =>
      p.defs.every((d) => d.role !== 'availability')
    )
  );
});

test('munições: Quantidade é packSize (número com unidade), peso do pacote é número em g', () => {
  const defs = plan('municoes').defs;
  const quantity = defs.find((d) => d.label === 'Quantidade');
  assert.equal(quantity?.role, 'packSize');
  assert.equal(quantity?.type, 'number');
  assert.equal(quantity?.unit, 'unidades');
  const weight = defs.find((d) => d.label === 'Peso do Pacote');
  assert.equal(weight?.role, null);
  assert.equal(weight?.type, 'number');
  assert.equal(weight?.unit, 'g');
  // "Disponibilidade" de uma opção só herda a lista das armas.
  assert.deepEqual(
    defs.find((d) => d.label === 'Disponibilidade')?.options,
    plan('espadas').defs.find((d) => d.label === 'Disponibilidade')?.options
  );
});

test('imagem: toda categoria tem o papel image (as células são só imagem)', () => {
  for (const p of plans.values()) assert.ok(hasImageRole(p), p.key);
  assert.equal(hasImageRole(undefined), false);
});

test('extra: "20 unidades" vira o número 20 e "600 g" vira 600', () => {
  const p = plan('municoes');
  const arrows = itemOf('Flechas Convencionais');
  const { extra, warnings } = extraOf(p, arrows);
  assert.deepEqual(extra, {
    compatibilidade: 'Arcos',
    quantidade: 20,
    pesoDoPacote: 600,
    disponibilidade: 'Convencional',
  });
  assert.equal(warnings.length, 0);
  assert.equal(arrows.packSize, 20);
});

test('extra: arma leva só as colunas sem campo tipado, mais o espelho dos papéis do formato novo', () => {
  const sword = itemOf('Adaga de Ferro');
  const { extra } = extraOf(plan('adagas-e-facas'), sword);
  assert.deepEqual(extra, {
    categoria: 'Simples',
    empunhaduraEPropriedades: 'Uma mão, Leve, Acuidade, Arremesso',
    alcance: '1m | 6/18m',
    durabilidadeEPeso: '10 | 500gr',
    disponibilidade: 'Convencional',
  });
  // Nada de nome, imagem, rank, dano ou preço no extra.
  for (const key of ['nome', 'imagem', 'rank', 'dano', 'preco']) {
    assert.ok(!(key in extra), key);
  }
  assert.equal(sword.range, '1m | 6/18m');
  assert.deepEqual(sword.properties, ['Leve', 'Acuidade', 'Arremesso']);
});

test('extra: valor que a coluna recusa fica fora e vira aviso, sem derrubar o item', () => {
  const p = plan('municoes');
  const arrows = itemOf('Flechas Convencionais');
  const cells = [...(arrows.cells ?? [])];
  cells[3] = '20 caixas'; // unidade diferente da coluna
  cells[5] = 'Raríssima'; // fora das opções da lista
  const { extra, warnings } = extraOf(p, { ...arrows, cells });
  assert.equal(extra.quantidade, undefined);
  assert.equal(extra.disponibilidade, undefined);
  assert.equal(extra.compatibilidade, 'Arcos');
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((w) => w.type === 'cell-invalid'));
  assert.ok(warnings.every((w) => w.item === 'Flechas Convencionais'));
});

test('extra: célula vazia não entra', () => {
  const p = plan('adagas-e-facas');
  const item = itemOf('Adaga de Ferro');
  const cells = [...(item.cells ?? [])];
  cells[2] = '-';
  const { extra } = extraOf(p, { ...item, cells });
  assert.ok(!('categoria' in extra));
});

test('dano com duas formas: Versátil recebe o segundo dado; sem Versátil, a primeira forma + aviso', () => {
  const twoForms = t17.warnings.filter((w) => w.type === 'damage-two-forms');
  assert.equal(twoForms.length, 15);
  const versatile = t17.items.filter((i) =>
    i.properties?.some((p) => /^Versátil \(/.test(p))
  );
  assert.ok(versatile.length > 0);
  assert.ok(
    versatile.every((i) => i.damage !== null),
    'a primeira forma é o dano'
  );
});

test('empunhadura: duas mãos, par de mãos, pernas e pés', () => {
  assert.ok(t17.items.some((i) => i.twoHanded));
  const slots = new Set(t17.items.map((i) => JSON.stringify(i.slots ?? null)));
  assert.ok(slots.has('["hand","offhand"]'));
  assert.ok(slots.has('["legs"]'));
  assert.ok(slots.has('["feet"]'));
});

test('prévia legível: nome, itens, ação e as colunas com papel/tipo/opções', () => {
  const text = formatColumnsPreview(
    columnsReportOf(plan('municoes'), 'create')
  ).join('\n');
  assert.match(text, /Munições — 5 itens — categoria nova/);
  assert.match(text, /Quantidade \[quantidade\] → papel packSize · number/);
  assert.match(text, /unidade unidades/);
  const kept = formatColumnsPreview(
    columnsReportOf(plan('espadas'), 'kept', true)
  ).join('\n');
  assert.match(kept, /NÃO sobrescreve/);
  assert.match(kept, /diferem/);
  const select = formatColumnsPreview(
    columnsReportOf(plan('espadas'), 'plan')
  ).join('\n');
  assert.match(select, /opções: Exótica, Marcial, Simples/);
});

test('relatório: columns[] traz id, rótulo, papel, tipo e opções', () => {
  const entry = columnsReportOf(plan('espadas'), 'write');
  const category = entry.columns.find((c) => c.id === 'categoria');
  assert.equal(category?.type, 'select');
  assert.equal(category?.role, null);
  assert.deepEqual(category?.options, ['Exótica', 'Marcial', 'Simples']);
  assert.equal(entry.itemCount, 12);
});

test('t18 (preparado): luvas ficam de fora e as peças ganham o espaço do corpo', () => {
  const t18 = load('v2', 't18-loja-de-armaduras');
  const kept = t18.categories.filter((c) => !c.ignored);
  assert.equal(t18.categories.length - kept.length, 1);
  assert.ok(t18.warnings.some((w) => w.type === 'ignored-category'));
  const p = planCategoryColumns(kept, t18.items);
  assert.equal(p.size, kept.length);
});

test('catálogo: colunas do formato novo (alcance, propriedades, quantidade) aparecem; imagem não', () => {
  const defs = plan('municoes').defs;
  const keys = customColumnsOf({ columnDefs: defs }).map((c) => c.key);
  assert.ok(keys.includes('quantidade'));
  assert.ok(keys.includes('compatibilidade'));
  assert.ok(!keys.includes('imagem'));
  assert.ok(!keys.includes('nome'));
  assert.ok(!keys.includes('preco'));
  const weapon = customColumnsOf({
    columnDefs: plan('espadas').defs,
  }).map((c) => c.key);
  assert.ok(weapon.includes('alcance'));
  assert.ok(weapon.includes('empunhaduraEPropriedades'));
});

test('catálogo: cabeçalhos do formato novo não viram coluna extra; no legado o Alcance segue extra', () => {
  const v2 = extraColumnsOf({
    columns: t17.categories[0].headers,
  }).map((c) => c.key);
  assert.deepEqual(v2, ['categoria', 'durabilidadeEPeso', 'disponibilidade']);
  const legacy = extraColumnsOf({
    columns: ['Tier', 'Nome', 'Custo', 'Alcance'],
  }).map((c) => c.key);
  assert.deepEqual(legacy, ['nome', 'alcance']);
});

if (failed) {
  console.error(`\n${failed} falhou`);
  process.exit(1);
}
console.log('\nOK');
