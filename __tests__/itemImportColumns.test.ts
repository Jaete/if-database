/**
 * Colunas no importador (fase 1): plano de `columnDefs` por categoria, `extra`
 * convertido a partir das células e a prévia legível. Módulo puro, com as
 * fixtures do formato novo. `npm run test:item-import`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { cleanColumnDefs, type IColumnDef } from '../lib/itemColumns';
import { curatedFields } from '../services/itemCuration';
import {
  columnsReportOf,
  extraOf,
  formatColumnsPreview,
  hasImageRole,
  mergeColumnDefs,
  mergeExtra,
  planCategoryColumns,
  resolveColumnPlans,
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
  // 15 antes; as 6 Espadas Longas/Machados Versáteis agora gravam twoHandDamage
  // e saem do aviso; sobram os 9 sem Versátil (Chakram, Bumerangue, Gunblade).
  assert.equal(twoForms.length, 9);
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
    columnsReportOf(plan('espadas'), 'kept', {
      added: ['Raridade'],
      missing: [{ id: 'x', label: 'X', forumHeader: 'Xis' }],
      typeMismatch: [
        { id: 'y', label: 'Y', stored: 'text', inferred: 'number' },
      ],
    })
  ).join('\n');
  assert.match(kept, /NÃO sobrescreve/);
  assert.match(kept, /"Raridade": nova no fórum, não adicionada/);
  assert.match(kept, /"Xis" sumiu do fórum/);
  assert.match(kept, /salva como text, o fórum indica number/);
  const select = formatColumnsPreview(
    columnsReportOf(plan('espadas'), 'create'),
    'colunas inferidas (banco não consultado)'
  ).join('\n');
  assert.match(select, /banco não consultado/);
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

// ─── Fase 2: mesclagem com as colunas salvas ───────────────────────────────

const inferred = (slug: string): IColumnDef[] => plan(slug).inferred;
const headersOf = (slug: string) => plan(slug).headers;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const mergeOf = (
  slug: string,
  stored: IColumnDef[] | undefined,
  curated: boolean,
  previousHeaders: string[] = headersOf(slug)
) =>
  mergeColumnDefs({
    inferred: inferred(slug),
    stored,
    curated,
    previousHeaders,
    headers: headersOf(slug),
  });

test('mescla: sem colunas salvas usa as inferidas (write)', () => {
  const r = mergeOf('espadas', undefined, false);
  assert.equal(r.action, 'write');
  assert.deepEqual(r.defs, inferred('espadas'));
  assert.deepEqual(r.diff, { added: [], missing: [], typeMismatch: [] });
});

test('mescla: salvas iguais às inferidas, não curadas: unchanged', () => {
  const r = mergeOf('espadas', clone(inferred('espadas')), false);
  assert.equal(r.action, 'unchanged');
  assert.deepEqual(r.defs, inferred('espadas'));
});

test('mescla: não curadas preservam os ids salvos, casando pelo cabeçalho do fórum', () => {
  const stored = clone(inferred('espadas')).map((d) =>
    d.id === 'categoria' ? { ...d, id: 'classeArma', label: 'Classe' } : d
  );
  const r = mergeOf('espadas', stored, false);
  assert.equal(r.action, 'update');
  const ids = r.defs.map((d) => d.id);
  assert.ok(ids.includes('classeArma'));
  assert.ok(!ids.includes('categoria'));
  // O rótulo volta ao inferido (as colunas importadas seguem o fórum).
  assert.equal(r.defs.find((d) => d.id === 'classeArma')?.label, 'Categoria');
  assert.deepEqual(r.diff.renamedIds, [
    { from: 'categoria', to: 'classeArma' },
  ]);
  assert.equal(r.idOf.get('categoria'), 'classeArma');
});

test('mescla: casa por rótulo e, para coluna com papel, pelo papel', () => {
  const stored = clone(inferred('espadas')).map((d) => {
    const copy = { ...d };
    delete copy.forumHeader;
    if (d.id === 'categoria') return { ...copy, id: 'porRotulo' };
    if (d.role === 'damage') return { ...copy, id: 'porPapel', label: 'Dano!' };
    return copy;
  });
  const r = mergeOf('espadas', stored, false);
  const ids = r.defs.map((d) => d.id);
  assert.ok(ids.includes('porRotulo'));
  assert.ok(ids.includes('porPapel'));
  assert.equal(r.defs.find((d) => d.id === 'porPapel')?.role, 'damage');
});

test('mescla: coluna nova no fórum ganha id novo e único', () => {
  const base = clone(inferred('espadas'));
  const dropped = base.find((d) => d.id === 'disponibilidade');
  assert.ok(dropped);
  // A salva não conhece "Disponibilidade" e já usa o id dela em outra coluna.
  const stored = base
    .filter((d) => d.id !== 'disponibilidade')
    .map((d) => (d.id === 'categoria' ? { ...d, id: 'disponibilidade' } : d));
  const r = mergeOf('espadas', stored, false);
  const ids = r.defs.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('disponibilidade'));
  assert.ok(ids.includes('disponibilidade2'));
  assert.equal(
    r.defs.find((d) => d.id === 'disponibilidade2')?.forumHeader,
    dropped.forumHeader
  );
  assert.ok(cleanColumnDefs(r.defs).ok);
});

test('mescla: coluna salva que sumiu do fórum sai (e vai para o diff)', () => {
  const stored = [
    ...clone(inferred('espadas')),
    {
      ...clone(inferred('espadas'))[0],
      id: 'antiga',
      label: 'Antiga',
      role: null,
      forumHeader: 'Antiga',
    } as IColumnDef,
  ];
  const r = mergeOf('espadas', stored, false);
  assert.equal(r.action, 'update');
  assert.ok(!r.defs.some((d) => d.id === 'antiga'));
  assert.deepEqual(r.diff.missing, [
    { id: 'antiga', label: 'Antiga', forumHeader: 'Antiga' },
  ]);
});

test('mescla: curada fica intacta; added, missing e typeMismatch no diff', () => {
  const all = clone(inferred('espadas'));
  // A staff removeu "Disponibilidade", renomeou "Categoria", mudou um tipo e
  // criou uma coluna no app; "Alcance" some do fórum numa importação futura.
  const stored = all
    .filter((d) => d.id !== 'disponibilidade')
    .map((d) =>
      d.id === 'categoria'
        ? { ...d, label: 'Classe (staff)', type: 'text' as const }
        : d
    );
  stored.push({
    ...all[0],
    id: 'minha',
    label: 'Minha',
    role: null,
  } as IColumnDef);
  delete stored[stored.length - 1].forumHeader;
  const before = clone(stored);
  // Importação anterior já tinha todas as colunas: "Disponibilidade" foi removida pela staff.
  const r = mergeOf('espadas', stored, true);
  assert.equal(r.action, 'kept');
  assert.deepEqual(r.defs, before);
  assert.deepEqual(r.diff.added, [], 'removida pela staff não volta nem avisa');
  assert.deepEqual(r.diff.missing, []);
  assert.deepEqual(r.diff.typeMismatch, [
    {
      id: 'categoria',
      label: 'Classe (staff)',
      stored: 'text',
      inferred: 'select',
    },
  ]);
  // O cabeçalho que não existia antes aparece como adicionado.
  const withNew = mergeOf(
    'espadas',
    stored,
    true,
    headersOf('espadas').filter((h) => h !== 'Disponibilidade')
  );
  assert.deepEqual(withNew.diff.added, ['Disponibilidade']);
  // Coluna salva do fórum cujo cabeçalho sumiu.
  const gone = mergeColumnDefs({
    inferred: inferred('espadas').filter((d) => d.id !== 'categoria'),
    stored,
    curated: true,
    previousHeaders: headersOf('espadas'),
    headers: headersOf('espadas').filter((h) => h !== 'Categoria'),
  });
  assert.deepEqual(
    gone.diff.missing.map((m) => m.id),
    ['categoria']
  );
});

test('resolveColumnPlans: ação por categoria e byIndex sobre as colunas efetivas', () => {
  const stored = new Map<
    string,
    import('../lib/itemImportColumns').IStoredCategory
  >();
  const saved = clone(inferred('espadas')).map((d) =>
    d.id === 'categoria' ? { ...d, id: 'classeArma', label: 'Classe' } : d
  );
  stored.set('t17:espadas', {
    columnDefs: saved,
    columns: headersOf('espadas'),
    curatedFields: [],
  });
  stored.set('t17:arcos', {
    columnDefs: undefined,
    columns: [],
    curatedFields: [],
  });
  const resolved = resolveColumnPlans(plans, stored);
  assert.equal(resolved.get('t17:espadas')?.action, 'update');
  assert.equal(resolved.get('t17:arcos')?.action, 'write');
  assert.equal(resolved.get('t17:municoes')?.action, 'create');
  const espadas = resolved.get('t17:espadas');
  assert.ok(espadas);
  assert.ok(espadas.byIndex.some((d) => d?.id === 'classeArma'));
  assert.ok(!espadas.byIndex.some((d) => d?.id === 'categoria'));
  // O extra de um item sai com a chave preservada.
  const sword = t17.items.find((i) => i.categorySlug === 'espadas');
  assert.ok(sword);
  assert.ok('classeArma' in extraOf(espadas, sword).extra);
  // Curada: as salvas valem, e o byIndex só aponta para elas.
  stored.set('t17:espadas', {
    columnDefs: saved.filter((d) => d.id !== 'classeArma'),
    columns: headersOf('espadas'),
    curatedFields: ['columnDefs'],
  });
  const kept = resolveColumnPlans(plans, stored).get('t17:espadas');
  assert.equal(kept?.action, 'kept');
  assert.ok(!kept?.byIndex.some((d) => d?.id === 'classeArma'));
  assert.equal(kept?.defs.length, saved.length - 1);
});

test('mesclagem do extra: célula curada mantida, chave do app preservada, inválida mantém o atual', () => {
  const current = { a: 'velho', b: 5, c: 'x', doApp: 'meu', gone: 1 };
  const forum = { a: 'novo', b: 9 };
  const produced = { keys: ['a', 'b', 'c', 'd', 'inv'], invalid: ['inv'] };
  // "c" vazia no fórum apaga; "inv" inválida mantém; "doApp"/"gone" ficam.
  const r = mergeExtra(
    { ...current, inv: 'atual' },
    forum,
    produced,
    new Set()
  );
  assert.deepEqual(r.extra, {
    a: 'novo',
    b: 9,
    doApp: 'meu',
    gone: 1,
    inv: 'atual',
  });
  assert.equal(r.blocked, false);
  // `extra.a` curada: a fica; o resto segue o fórum.
  const cell = mergeExtra(current, forum, produced, new Set(['extra.a']));
  assert.equal(cell.extra.a, 'velho');
  assert.equal(cell.extra.b, 9);
  assert.equal('c' in cell.extra, false);
  assert.equal(cell.blocked, true);
  // `extra` legado congela tudo.
  const frozen = mergeExtra(current, forum, produced, new Set(['extra']));
  assert.deepEqual(frozen.extra, current);
  assert.equal(frozen.blocked, true);
  // Sem diferença com a curadoria: não conta como bloqueio.
  const same = mergeExtra(
    { a: 'novo', b: 9 },
    forum,
    produced,
    new Set(['extra'])
  );
  assert.equal(same.blocked, false);
  assert.equal(
    mergeExtra(undefined, forum, produced, new Set()).extra.a,
    'novo'
  );
});

test('curatedFields: extra.<id> explícito substitui o extra inteiro', () => {
  assert.deepEqual(curatedFields({ extra: {}, price: 1 }).sort(), [
    'extra',
    'price',
  ]);
  assert.deepEqual(
    curatedFields({ extra: {}, price: 1 }, ['extra.a', 'extra.b']).sort(),
    ['extra.a', 'extra.b', 'price']
  );
  assert.deepEqual(curatedFields({ extra: {} }, []), []);
  assert.deepEqual(curatedFields({ 'weapon.range': 'x' }, undefined), [
    'weapon',
  ]);
});

if (failed) {
  console.error(`\n${failed} falhou`);
  process.exit(1);
}
console.log('\nOK');
