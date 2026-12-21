/**
 * Plano da importação de itens por CSV (puro, sem banco): o plano contra uma
 * foto do banco, a prévia/aplicar com modelos falsos e as colunas forçadas da
 * inferência. `npm run test:item-csv-import`.
 */
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  CsvImportError,
  buildCsvPlan,
  freeCategorySlug,
  freeItemSlug,
  readCsvImportBody,
  runCsvImport,
  type ICsvImportInput,
  type ICsvSnapshot,
} from '../services/itemCsvImport.service';
import { createImportCache } from '../services/itemImportCache';
import type { IItemModels } from '../services/itemImport.service';
import { BUILTIN_SHOP_VIEWS } from '../lib/itemCatalog';
import { inferColumnDefs } from '../lib/itemColumnInfer';
import { cleanColumnDefs, type IColumnDef } from '../lib/itemColumns';

let passed = 0;
let failed = false;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL  ${name}\n`, error);
  }
};

type Doc = Record<string, unknown>;

const defs = (list: Partial<IColumnDef>[]): IColumnDef[] => {
  const out = cleanColumnDefs(list);
  assert.ok(out.ok, out.ok ? '' : out.errors.join(' '));
  return out.ok ? out.defs : [];
};

const WEAPON_DEFS = defs([
  { id: 'nome', label: 'Nome', role: 'name', type: 'text', required: true },
  { id: 'preco', label: 'Preço', role: 'price', type: 'gil' },
  { id: 'dano', label: 'Dano', role: 'damage', type: 'text' },
  {
    id: 'peso',
    label: 'Peso',
    role: null,
    type: 'number',
    unit: 'kg',
  },
  { id: 'nota', label: 'Nota', role: null, type: 'text' },
  { id: 'descricao', label: 'Descrição', role: 'description', type: 'text' },
  {
    id: 'props',
    label: 'Empunhadura e propriedades',
    role: 'properties',
    type: 'text',
  },
]);

const category = (
  key: string,
  name: string,
  extra: Doc = {}
): Doc & { _id: Types.ObjectId } => {
  const [topic, slug] = key.split(':');
  return {
    _id: new Types.ObjectId(),
    key,
    name,
    slug,
    topic,
    kind: 'weapon',
    columns: [],
    columnDefs: WEAPON_DEFS,
    defaultSlots: ['hand'],
    properties: [],
    notes: [],
    description: '',
    banner: null,
    twoHanded: false,
    offShop: false,
    shop: topic === 'app' ? 'app' : undefined,
    source: { source: topic === 'app' ? 'app' : 'forum', topic, key },
    curatedFields: [],
    ...extra,
  };
};

const item = (
  catDoc: Doc,
  name: string,
  extra: Doc = {},
  origin: 'forum' | 'app' = 'app'
): Doc => ({
  _id: new Types.ObjectId(),
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  categoryKey: catDoc.key,
  categoryName: catDoc.name,
  categoryId: catDoc._id,
  extra: {},
  curatedFields: [],
  offShop: false,
  weapon: null,
  price: null,
  description: null,
  source: {
    source: origin,
    topic: origin === 'app' ? 'csv' : 't17',
    key: `${origin}:${name}`,
  },
  ...extra,
});

const EMPTY: ICsvSnapshot = { categories: [], items: [] };
const many = (
  csv: string,
  snapshot: ICsvSnapshot = EMPTY,
  extra: Partial<ICsvImportInput> = {}
) =>
  buildCsvPlan(
    {
      csv,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
      ...extra,
    },
    snapshot
  );

const swords = category('t17:espadas', 'Espadas');
const spears = category('t17:lancas', 'Lanças');

// ─── Single ────────────────────────────────────────────────────────────────

void (async () => {
  await test('single horizontal: um item na categoria escolhida', () => {
    const plan = buildCsvPlan(
      {
        csv: 'Nome;Preço;Dano;Peso\nEspada Curta;50;1d6;2 kg\n',
        mode: 'single',
        categoryKey: 't17:espadas',
        existing: 'update',
      },
      { categories: [swords], items: [] }
    );
    assert.equal(plan.report.shape, 'horizontal');
    assert.equal(plan.report.totals.created, 1);
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.equal(doc.name, 'Espada Curta');
    assert.equal(doc.slug, 'espada-curta');
    assert.equal(doc.price, 50);
    assert.deepEqual(doc.source, {
      source: 'app',
      topic: 'csv',
      post: null,
      key: 'app:espada-curta',
    });
    assert.equal(doc.shop, 't17');
    assert.equal(doc.categoryKey, 't17:espadas');
    assert.equal(doc.categoryId, swords._id);
    assert.deepEqual(doc.extra, { peso: 2 });
    assert.deepEqual(doc.curatedFields, []);
    assert.equal(doc.offShop, false);
    assert.equal(plan.categoryDocs.length, 0);
  });

  await test('single vertical: campo|valor', () => {
    const plan = buildCsvPlan(
      {
        csv: 'Nome;Lança Longa\nPreço;80\nDano;1d8\nDescrição;Comprida\n',
        mode: 'single',
        categoryKey: 't17:lancas',
        existing: 'update',
      },
      { categories: [spears], items: [] }
    );
    assert.equal(plan.report.shape, 'vertical');
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.equal(doc.name, 'Lança Longa');
    assert.equal(doc.price, 80);
    assert.equal(doc.description, 'Comprida');
  });

  await test('single: tabela com várias linhas é erro tipado', () => {
    assert.throws(
      () =>
        buildCsvPlan(
          {
            csv: 'Nome;Preço\nA;1\nB;2\n',
            mode: 'single',
            categoryKey: 't17:espadas',
            existing: 'update',
          },
          { categories: [swords], items: [] }
        ),
      (e) => e instanceof CsvImportError && e.reason === 'ambiguous-single'
    );
  });

  await test('single: categoria inexistente ou fora da loja', () => {
    const off = category('t17:velhas', 'Velhas', { offShop: true });
    for (const [key, reason] of [
      ['t17:nao-existe', 'unknown-category'],
      ['t17:velhas', 'category-off-shop'],
    ] as const) {
      assert.throws(
        () =>
          buildCsvPlan(
            {
              csv: 'Nome;Preço\nA;1\n',
              mode: 'single',
              categoryKey: key,
              existing: 'update',
            },
            { categories: [off], items: [] }
          ),
        (e) => e instanceof CsvImportError && e.reason === reason
      );
    }
  });

  await test('single: columnMap corrige o casamento de uma coluna', () => {
    const plan = buildCsvPlan(
      {
        csv: 'Nome;Observação\nEspada;Afiada\n',
        mode: 'single',
        categoryKey: 't17:espadas',
        existing: 'update',
        columnMap: [['Observação', 'nota']],
      },
      { categories: [swords], items: [] }
    );
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.deepEqual(doc.extra, { nota: 'Afiada' });
    const col = plan.report.categories[0].columns.find(
      (c) => c.header === 'Observação'
    );
    assert.equal(col?.columnId, 'nota');
    assert.throws(
      () =>
        buildCsvPlan(
          {
            csv: 'Nome;Observação\nEspada;Afiada\n',
            mode: 'single',
            categoryKey: 't17:espadas',
            existing: 'update',
            columnMap: [['Observação', 'nao-existe']],
          },
          { categories: [swords], items: [] }
        ),
      (e) => e instanceof CsvImportError && e.reason === 'bad-column-map'
    );
  });

  await test('single: columnMap com cabeçalhos "Peso (kg.)" e "$ Preço"', () => {
    const plan = buildCsvPlan(
      {
        csv: 'Nome;Peso (kg.);$ Preço\nEspada;2;50\n',
        mode: 'single',
        categoryKey: 't17:espadas',
        existing: 'update',
        columnMap: [
          ['Peso (kg.)', 'peso'],
          ['$ Preço', 'preco'],
        ],
      },
      { categories: [swords], items: [] }
    );
    const cols = plan.report.categories[0].columns;
    assert.equal(cols.find((c) => c.header === 'Peso (kg.)')?.columnId, 'peso');
    assert.equal(cols.find((c) => c.header === '$ Preço')?.columnId, 'preco');
  });

  // ─── Many: categorias ────────────────────────────────────────────────────

  await test('many: categoria existente (caixa e acento não importam)', () => {
    const plan = many(
      'Nome;Categoria do app;Preço\nA;ESPADAS;1\nB;espadas;2\nC;Lancas;3\n',
      { categories: [swords, spears], items: [] }
    );
    assert.equal(plan.report.categories.length, 2);
    const byKey = Object.fromEntries(
      plan.report.categories.map((c) => [c.key, c])
    );
    assert.equal(byKey['t17:espadas'].created, 2);
    assert.equal(byKey['t17:lancas'].created, 1);
    assert.equal(plan.categoryDocs.length, 0);
    assert.equal(plan.report.categoryColumn?.header, 'Categoria do app');
    assert.equal(plan.report.categoryColumn?.guessed, true);
    assert.equal(plan.report.canApply, true);
  });

  await test('many: categoria nova vai para a seção escolhida, sem fórum', () => {
    const plan = many(
      'Nome;Categoria do app;Preço;Vazia\nA;Tesouros;10;\nB;Tesouros;20;\n',
      { categories: [swords], items: [] },
      { newCategoryShop: 't18' }
    );
    assert.equal(plan.categoryDocs.length, 1);
    const cat = plan.categoryDocs[0];
    assert.equal(cat.key, 'app:tesouros');
    assert.equal(cat.topic, 'app');
    assert.equal(cat.shop, 't18');
    assert.deepEqual(cat.source, {
      source: 'app',
      topic: 'app',
      post: null,
      key: 'app:tesouros',
    });
    assert.equal(cat.kind, 'misc');
    // A coluna de categoria e a vazia não viram colunas.
    const ids = (cat.columnDefs as IColumnDef[]).map((d) => d.id);
    assert.deepEqual(ids, ['nome', 'preco']);
    const report = plan.report.categories[0];
    assert.equal(report.isNew, true);
    assert.equal(report.shop, 't18');
    assert.equal(
      report.columns.find((c) => c.header === 'Vazia')?.status,
      'empty'
    );
    assert.equal(plan.report.totals.newCategories, 1);
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.equal(doc.categoryKey, 'app:tesouros');
    assert.equal(doc.categoryId, cat._id);
    // A coluna de categoria não foi gravada como célula.
    assert.equal(
      Object.keys(doc.extra as object).includes('categoriaDoApp'),
      false
    );
  });

  await test('many: categoria nova não colide com chave existente', () => {
    const taken = category('app:tesouros', 'Tesouros');
    const snap = { categories: [taken], items: [] };
    const csv = 'Nome;Categoria do app\nA;Tesouros\n';
    // O valor reconhece a existente.
    assert.equal(many(csv, snap).categoryDocs.length, 0);
    // Pedindo para criar, a chave nova é livre.
    const created = many(csv, snap, {
      resolutions: [{ value: 'tesouros', create: true, shop: 't17' }],
    });
    assert.equal(created.categoryDocs[0].key, 'app:tesouros-2');
    assert.equal(created.categoryDocs[0].shop, 't17');
  });

  await test('many: categoria nova sem seção, com app ou inexistente é recusada', () => {
    const csv = 'Nome;Categoria do app\nA;Tesouros\n';
    for (const shop of [undefined, '', 'app', 'zz-nao-existe']) {
      assert.throws(
        () => many(csv, EMPTY, { newCategoryShop: shop }),
        (e: unknown) =>
          e instanceof CsvImportError &&
          e.reason === 'shop-required' &&
          e.status === 400 &&
          e.message === 'Escolha a seção da categoria nova.'
      );
    }
    // Resolução por valor sobrepõe o padrão e também é validada.
    assert.throws(() =>
      many(csv, EMPTY, {
        newCategoryShop: 't17',
        resolutions: [{ value: 'tesouros', create: true, shop: 'app' }],
      })
    );
  });

  await test('readCsvImportBody lê a seção das categorias novas', () => {
    const input = readCsvImportBody({
      csv: 'a',
      mode: 'many',
      existing: 'update',
      newCategoryShop: ' t18 ',
      resolutions: [
        { value: 'x', create: true, shop: 't17' },
        { value: 'y', skip: true, shop: 't20' },
      ],
    });
    assert.equal(input.newCategoryShop, 't18');
    assert.equal(input.resolutions?.[0].shop, 't17');
    assert.equal(input.resolutions?.[1].shop, undefined);
  });

  await test('many: seção personalizada vale; categorias novas em seções diferentes por valor', () => {
    const snap = {
      categories: [],
      items: [],
      shops: [
        ...BUILTIN_SHOP_VIEWS,
        {
          id: 'shop-consumiveis',
          name: 'Consumíveis',
          label: 'Consumíveis',
          custom: true,
        },
      ],
    };
    const plan = many('Nome;Categoria do app\nA;Facas\nB;Poções\n', snap, {
      newCategoryShop: 'shop-consumiveis',
      resolutions: [{ value: 'facas', create: true, shop: 't17' }],
    });
    const byName = Object.fromEntries(
      plan.categoryDocs.map((c) => [c.name, c.shop])
    );
    assert.deepEqual(byName, { Facas: 't17', Poções: 'shop-consumiveis' });
    const rep = Object.fromEntries(
      plan.report.categories.map((c) => [c.name, c.shop])
    );
    assert.deepEqual(rep, byName);
    // O item herda a seção da categoria.
    const docs = plan.itemOps.map(
      (o) => (o as { insertOne: { document: Doc } }).insertOne.document
    );
    assert.deepEqual(docs.map((d) => d.shop).sort(), [
      'shop-consumiveis',
      't17',
    ]);
  });

  await test('many: valor ambíguo trava a aplicação e vira pendência', () => {
    const a = category('t17:arcos-curtos', 'Arcos Curtos');
    const b = category('t17:arcos-longos', 'Arcos Longos');
    const snap = { categories: [a, b], items: [] };
    const csv = 'Nome;Categoria do app\nArco X;Arcos\nArco Y;Arcos Longos\n';
    const plan = many(csv, snap);
    assert.equal(plan.report.canApply, false);
    assert.equal(plan.report.pending.length, 1);
    assert.equal(plan.report.pending[0].kind, 'ambiguous');
    assert.equal(plan.report.pending[0].rows, 1);
    assert.deepEqual(
      plan.report.pending[0].candidates.map((c) => c.key).sort(),
      ['t17:arcos-curtos', 't17:arcos-longos']
    );
    assert.equal(plan.report.totals.created, 1);
    // Resolvido por chave, destrava.
    const solved = many(csv, snap, {
      resolutions: [{ value: 'arcos', key: 't17:arcos-curtos' }],
    });
    assert.equal(solved.report.canApply, true);
    assert.equal(solved.report.totals.created, 2);
    // Resolução com categoria inexistente é erro.
    assert.throws(
      () => many(csv, snap, { resolutions: [{ value: 'arcos', key: 'x:y' }] }),
      (e) => e instanceof CsvImportError && e.reason === 'unknown-category'
    );
    // Pular as linhas também destrava.
    const skipped = many(csv, snap, {
      resolutions: [{ value: 'Arcos', skip: true }],
    });
    assert.equal(skipped.report.canApply, true);
    assert.equal(skipped.report.totals.created, 1);
  });

  await test('many: sem categoria a linha é pulada, com aviso', () => {
    const plan = many('Nome;Categoria do app\nA;Espadas\nB;\n', {
      categories: [swords],
      items: [],
    });
    assert.equal(plan.report.totals.created, 1);
    assert.equal(plan.report.skippedRows.length, 1);
    assert.equal(plan.report.skippedRows[0].reason, 'no-category');
    assert.equal(plan.report.skippedRows[0].name, 'B');
    assert.ok(plan.report.warnings.some((w) => /sem categoria/.test(w)));
  });

  await test('many: sem coluna de categoria é erro com os cabeçalhos', () => {
    assert.throws(
      () => many('Nome;Preço\nA;1\n'),
      (e) =>
        e instanceof CsvImportError &&
        e.reason === 'no-category-column' &&
        Array.isArray(e.details?.headers)
    );
    // "Categoria" simples sem valores de categoria existente não é adivinhada,
    // mas pode ser escolhida (cabeçalho ou índice).
    const csv = 'Nome;Categoria\nA;Gemas\n';
    assert.throws(() => many(csv));
    const byName = many(csv, EMPTY, { categoryColumn: 'categoria' });
    assert.equal(byName.report.categoryColumn?.guessed, false);
    assert.equal(
      many(csv, EMPTY, { categoryColumn: 1 }).categoryDocs.length,
      1
    );
    // categoryKey como destino das linhas sem coluna.
    const fallback = many(
      'Nome;Preço\nA;1\n',
      { categories: [swords], items: [] },
      {
        categoryKey: 't17:espadas',
      }
    );
    assert.equal(fallback.report.totals.created, 1);
  });

  // ─── Existentes ──────────────────────────────────────────────────────────

  await test('existing update: casa pelo nome sem caixa/acento e não duplica', () => {
    const old = item(swords, 'Espada Longa', {
      price: 10,
      slug: 'espada-longa',
    });
    const plan = many(
      'Nome;Categoria do app;Preço\nESPADA LÔNGA;Espadas;99\n',
      {
        categories: [swords],
        items: [old],
      }
    );
    assert.equal(plan.report.totals.updated, 1);
    assert.equal(plan.report.totals.created, 0);
    const op = plan.itemOps[0] as {
      updateOne: { filter: Doc; update: { $set: Doc } };
    };
    assert.equal(op.updateOne.filter._id, old._id);
    assert.deepEqual(op.updateOne.update.$set, { price: 99 });
    const detail = plan.report.categories[0].items[0];
    assert.equal(detail.status, 'updated');
    assert.deepEqual(
      detail.changes.map((c) => [c.field, c.before, c.after]),
      [['price', '10', '99']]
    );
    // O nome gravado não muda.
    assert.equal(detail.name, 'Espada Longa');
  });

  await test('existing skip: item que existe fica intacto', () => {
    const old = item(swords, 'Adaga', { price: 10 });
    const plan = many(
      'Nome;Categoria do app;Preço\nAdaga;Espadas;99\nFaca;Espadas;5\n',
      { categories: [swords], items: [old] },
      { existing: 'skip' }
    );
    assert.equal(plan.report.totals.skipped, 1);
    assert.equal(plan.report.totals.created, 1);
    assert.equal(plan.itemOps.length, 1);
    assert.equal(plan.report.categories[0].items[0].status, 'skipped');
    assert.equal(plan.report.categories[0].items[0].reason, 'exists');
  });

  await test('célula vazia ou "-" não apaga valor', () => {
    const old = item(swords, 'Adaga', {
      price: 10,
      description: 'Boa',
      extra: { peso: 1, nota: 'x' },
      weapon: {
        damage: { count: 1, die: 4, abilities: [], bonus: 0 },
        range: '5m',
        extraRange: null,
        shots: null,
        reload: null,
      },
    });
    const plan = many(
      'Nome;Categoria do app;Preço;Descrição;Peso;Nota;Dano\nAdaga;Espadas;;-;;—;\n',
      { categories: [swords], items: [old] }
    );
    assert.equal(plan.report.totals.updated, 0);
    assert.equal(plan.report.totals.unchanged, 1);
    assert.equal(plan.itemOps.length, 0);
    assert.equal(plan.report.changed, false);
  });

  await test('update: só as colunas preenchidas, extra mesclado e dano preserva alcance', () => {
    const old = item(swords, 'Adaga', {
      price: 10,
      extra: { peso: 1, nota: 'x' },
      weapon: {
        damage: { count: 1, die: 4, abilities: [], bonus: 0 },
        range: '5m',
        extraRange: null,
        shots: null,
        reload: null,
      },
    });
    const plan = many(
      'Nome;Categoria do app;Peso;Dano\nAdaga;Espadas;2 kg;1d6\n',
      { categories: [swords], items: [old] }
    );
    const set = (plan.itemOps[0] as { updateOne: { update: { $set: Doc } } })
      .updateOne.update.$set;
    assert.deepEqual(set.extra, { peso: 2, nota: 'x' });
    assert.equal((set.weapon as Doc).range, '5m');
    assert.equal(((set.weapon as Doc).damage as Doc).die, 6);
    assert.equal('price' in set, false);
  });

  await test('curadoria: item do fórum ganha curatedFields (extra por célula); item do app não', () => {
    const forum = item(
      swords,
      'Adaga',
      { price: 10, extra: { peso: 1 } },
      'forum'
    );
    const mine = item(swords, 'Faca', { price: 10 }, 'app');
    const plan = many(
      'Nome;Categoria do app;Preço;Peso\nAdaga;Espadas;20;3\nFaca;Espadas;20;\n',
      { categories: [swords], items: [forum, mine] }
    );
    const [a, b] = plan.itemOps as {
      updateOne: { filter: Doc; update: Doc };
    }[];
    assert.equal(a.updateOne.filter._id, forum._id);
    const add = a.updateOne.update.$addToSet as {
      curatedFields: { $each: string[] };
    };
    assert.deepEqual([...add.curatedFields.$each].sort(), [
      'extra.peso',
      'price',
    ]);
    assert.equal(b.updateOne.filter._id, mine._id);
    assert.equal('$addToSet' in b.updateOne.update, false);
  });

  await test('nome repetido na planilha: vale a última linha, com aviso', () => {
    const plan = many(
      'Nome;Categoria do app;Preço\nAdaga;Espadas;1\nadaga;Espadas;2\n',
      { categories: [swords], items: [] }
    );
    assert.equal(plan.report.totals.created, 1);
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.equal(doc.price, 2);
    assert.ok(plan.report.warnings.some((w) => /mais de uma vez/.test(w)));
    assert.equal(plan.report.skippedRows[0].reason, 'duplicate-name');
    assert.equal(plan.report.skippedRows[0].line, 2);
  });

  await test('slug do item novo não colide com existente nem com a própria planilha', () => {
    const other = item(spears, 'Adaga', { slug: 'adaga' });
    const plan = many('Nome;Categoria do app\nAdaga;Espadas\nAdaga;Novas\n', {
      categories: [swords, spears],
      items: [other],
    });
    const slugs = plan.itemOps.map(
      (o) => (o as { insertOne: { document: Doc } }).insertOne.document.slug
    );
    assert.deepEqual(slugs, ['adaga-2', 'adaga-3']);
    assert.equal(freeItemSlug('Adaga', new Set(['adaga'])), 'adaga-2');
    assert.equal(
      freeCategorySlug('Tesouros', new Set(['app:tesouros'])),
      'tesouros-2'
    );
  });

  // ─── Leitura da linha (mesmo parser do fórum) ────────────────────────────

  await test('dano "1D8+1/1D10" com Versátil gera twoHand como no fórum', () => {
    const plan = many(
      'Nome;Categoria do app;Dano;Empunhadura e propriedades\nEspada Bastarda;Espadas;1D8+1/1D10;Versátil\n',
      { categories: [swords], items: [] }
    );
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    const weapon = doc.weapon as Doc;
    assert.equal((weapon.damage as Doc).bonus, 1);
    assert.ok(weapon.twoHand, 'twoHand ausente');
    assert.deepEqual(doc.properties, ['Versátil (1d10)']);
  });

  await test('categoria nova: coluna de imagem com URL vira ícone; kind pelos papéis', () => {
    const plan = many(
      'Nome;Categoria do app;Imagem;Dano\nBastão;Cajados;https://img.example/b.png;1d6\nPedra;Cajados;texto;1d4\n',
      EMPTY
    );
    const [a, b] = plan.itemOps.map(
      (o) => (o as { insertOne: { document: Doc } }).insertOne.document
    );
    assert.equal(plan.categoryDocs[0].kind, 'weapon');
    const imageDef = (plan.categoryDocs[0].columnDefs as IColumnDef[]).find(
      (d) => d.id === 'imagem'
    );
    // Texto no lugar da imagem tira o papel da coluna: sem ícone.
    assert.equal(imageDef?.role, null);
    assert.equal(a.icon, null);
    assert.equal(b.icon, null);
    const ok = many(
      'Nome;Categoria do app;Imagem\nBastão;Cajados;https://img.example/b.png\nPedra;Cajados;\n',
      EMPTY
    );
    const [c, d] = ok.itemOps.map(
      (o) => (o as { insertOne: { document: Doc } }).insertOne.document
    );
    assert.equal(c.icon, 'https://img.example/b.png');
    assert.equal(d.icon, null);
  });

  await test('inferência com scope e nameAt forçados (CSV não exige "Imagem")', () => {
    const headers = ['Peso', 'Peça', 'Alcance'];
    const rows = [
      [{ text: '1 kg' }, { text: 'Arco' }, { text: '30m' }],
      [{ text: '2 kg' }, { text: 'Flecha' }, { text: '10m' }],
    ];
    const legacy = inferColumnDefs(headers, rows);
    // Sem imagem o cabeçalho é legado: "Alcance" não é papel e o nome é a 1ª.
    assert.equal(legacy.defs.find((d) => d.label === 'Alcance')?.role, null);
    assert.equal(legacy.defs.find((d) => d.role === 'name')?.label, 'Peso');
    const forced = inferColumnDefs(headers, rows, { scope: 'v2', nameAt: 1 });
    assert.equal(forced.defs.find((d) => d.label === 'Alcance')?.role, 'range');
    assert.equal(forced.defs.find((d) => d.role === 'name')?.label, 'Peça');
    assert.ok(cleanColumnDefs(forced.defs).ok);
  });

  await test('categoria existente: casamento é só leitura e cabeçalho sem coluna é ignorado', () => {
    const plan = many('Nome;Categoria do app;Preço;Cor\nA;Espadas;5;Azul\n', {
      categories: [swords],
      items: [],
    });
    const cols = plan.report.categories[0].columns;
    assert.equal(cols.find((c) => c.header === 'Preço')?.columnId, 'preco');
    assert.equal(cols.find((c) => c.header === 'Cor')?.status, 'unmapped');
    // Nenhuma coluna nova na categoria existente.
    assert.equal(plan.categoryDocs.length, 0);
  });

  // ─── Limites e erros ─────────────────────────────────────────────────────

  await test('limites: erros tipados', () => {
    const reason = (csv: string, extra: Partial<ICsvImportInput> = {}) => {
      try {
        many(csv, EMPTY, { categoryColumn: 1, ...extra });
      } catch (e) {
        if (e instanceof CsvImportError) return e.reason;
        throw e;
      }
      return null;
    };
    assert.equal(reason('x'.repeat(1024 * 1024 + 1)), 'too-large');
    const rows = Array.from({ length: 501 }, (_, i) => `i${i};c`).join('\n');
    assert.equal(reason(`Nome;Cat\n${rows}\n`), 'too-many-rows');
    const cols = Array.from({ length: 32 }, (_, i) => `c${i}`).join(';');
    assert.equal(reason(`${cols}\n`), 'too-many-columns');
    assert.equal(reason(`Nome;Cat\nA;${'y'.repeat(4001)}\n`), 'cell-too-long');
    assert.equal(reason(`${'h'.repeat(61)};Cat\nA;b\n`), 'header-too-long');
    assert.equal(reason('  \n\n'), 'empty');
    assert.equal(reason('Preço;Cat\n1;a\n'), 'no-name-column');
    assert.equal(reason('Nome;Cat\n"A;a\n'), 'invalid-csv');
    // Erro de tamanho tem status 413.
    try {
      many('x'.repeat(1024 * 1024 + 1));
    } catch (e) {
      assert.equal((e as CsvImportError).status, 413);
    }
  });

  await test('chaves perigosas: cabeçalho, valor de categoria e resolução viram dado, não chave', () => {
    const plan = many(
      'Nome;Categoria do app;__proto__;constructor\nA;__proto__;x;y\n',
      EMPTY,
      { resolutions: [{ value: '__proto__', create: true }] }
    );
    const ids = (plan.categoryDocs[0].columnDefs as IColumnDef[]).map(
      (d) => d.id
    );
    assert.ok(!ids.includes('__proto__') && !ids.includes('constructor'));
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.equal(Object.getPrototypeOf(doc.extra), Object.prototype);
    assert.equal(({} as Doc).x, undefined);
    assert.equal(plan.categoryDocs[0].name, '__proto__');
  });

  // ─── Corpo da rota ───────────────────────────────────────────────────────

  await test('readCsvImportBody: texto, base64 cp1252/utf-8 e validação', () => {
    const base = { mode: 'many', existing: 'update' };
    assert.equal(readCsvImportBody({ ...base, csv: 'a;b' }).csv, 'a;b');
    const utf8 = Buffer.from('Nome;Descrição\nÁgua;ç', 'utf8').toString(
      'base64'
    );
    assert.equal(
      readCsvImportBody({ ...base, csvBase64: utf8 }).csv,
      'Nome;Descrição\nÁgua;ç'
    );
    const cp = Buffer.from([0x4e, 0x6f, 0x6d, 0x65, 0x3b, 0xe7, 0xe3]).toString(
      'base64'
    );
    assert.equal(readCsvImportBody({ ...base, csvBase64: cp }).csv, 'Nome;çã');
    const parsed = readCsvImportBody({
      ...base,
      csv: 'x',
      categoryColumn: 'Seção',
      resolutions: [{ value: 'A', key: 't17:espadas' }],
      columnMap: [['Peso', 'peso']],
    });
    assert.equal(parsed.categoryColumn, 'Seção');
    assert.deepEqual(parsed.columnMap, [['Peso', 'peso']]);
    // Objeto não é mais aceito: só pares.
    for (const columnMap of [
      { Peso: 'peso' },
      'x',
      [['Peso']],
      [['Peso', 1]],
    ]) {
      assert.throws(
        () => readCsvImportBody({ ...base, csv: 'x', columnMap }),
        (e) => e instanceof CsvImportError && e.reason === 'bad-column-map'
      );
    }
    for (const bad of [
      { ...base, mode: 'x', csv: 'a' },
      { mode: 'many', csv: 'a' },
      { ...base },
      { ...base, csv: 'a', resolutions: [{ value: 'A' }] },
      { ...base, csv: 'a', resolutions: 'x' },
      { ...base, csv: 'a', categoryColumn: {} },
      { ...base, csvBase64: '***' },
    ]) {
      assert.throws(
        () => readCsvImportBody(bad as Record<string, unknown>),
        (e) => e instanceof CsvImportError && e.reason === 'bad-input'
      );
    }
    assert.throws(
      () =>
        readCsvImportBody({
          ...base,
          csvBase64: Buffer.alloc(1024 * 1024 + 1, 97).toString('base64'),
        }),
      (e) => e instanceof CsvImportError && e.reason === 'too-large'
    );
  });

  // ─── Prévia / aplicar com modelos falsos ─────────────────────────────────

  const fakeModels = (snap: { categories: Doc[]; items: Doc[] }) => {
    const writes = { categories: [] as unknown[], items: [] as unknown[] };
    const model = (docs: Doc[], sink: unknown[]) => ({
      find: () => ({ lean: async () => docs }),
      bulkWrite: async (ops: unknown[]) => {
        sink.push(...ops);
        return {};
      },
    });
    const models = {
      categories: model(snap.categories, writes.categories),
      items: model(snap.items, writes.items),
      effects: model([], []),
    } as unknown as IItemModels;
    return { models, writes };
  };

  const CSV = 'Nome;Categoria do app;Preço\nAdaga;Espadas;5\nFaca;Tesouros;1\n';
  const flow = async (
    state: { categories: Doc[]; items: Doc[] },
    body: Record<string, unknown>,
    cache = createImportCache(),
    userId = 'u1'
  ) => {
    const { models, writes } = fakeModels(state);
    const run = (b: Record<string, unknown>, user = userId) =>
      runCsvImport({ body: b, cache, userId: user, models });
    return { run, writes, cache, body };
  };

  await test('runCsvImport: prévia não grava; aplicar grava uma vez', async () => {
    const state = { categories: [swords], items: [] as Doc[] };
    const f = await flow(state, {});
    const base = {
      csv: CSV,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    };
    const preview = await f.run(base);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.applied, false);
    assert.equal(typeof preview.body.previewId, 'string');
    assert.equal(f.writes.items.length, 0);
    assert.equal(f.writes.categories.length, 0);
    const applied = await f.run({
      apply: true,
      previewId: preview.body.previewId,
    });
    assert.equal(applied.status, 200);
    assert.equal(applied.body.applied, true);
    assert.equal(f.writes.categories.length, 1);
    assert.equal(f.writes.items.length, 2);
    // A prévia foi consumida.
    const again = await f.run({
      apply: true,
      previewId: preview.body.previewId,
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.reason, 'preview-expired');
  });

  await test('runCsvImport: pendência não gera previewId; aplicar sem prévia é expirado', async () => {
    const a = category('t17:arcos-curtos', 'Arcos Curtos');
    const b = category('t17:arcos-longos', 'Arcos Longos');
    const f = await flow({ categories: [a, b], items: [] }, {});
    const preview = await f.run({
      csv: 'Nome;Categoria do app\nX;Arcos\n',
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.previewId, null);
    assert.equal(
      (preview.body.report as { canApply: boolean }).canApply,
      false
    );
    const bad = await f.run({ apply: true, previewId: 'nada' });
    assert.equal(bad.body.reason, 'preview-expired');
  });

  await test('runCsvImport: plan-changed quando o banco muda entre prévia e aplicar', async () => {
    const state = { categories: [swords], items: [] as Doc[] };
    const f = await flow(state, {});
    const preview = await f.run({
      csv: CSV,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    // Alguém criou "Adaga" no meio.
    state.items.push(item(swords, 'Adaga', { price: 1 }));
    const applied = await f.run({
      apply: true,
      previewId: preview.body.previewId,
    });
    assert.equal(applied.status, 409);
    assert.equal(applied.body.reason, 'plan-changed');
    assert.equal(typeof applied.body.previewId, 'string');
    assert.equal(f.writes.items.length, 0);
    // A nova prévia, aprovada, grava.
    const ok = await f.run({ apply: true, previewId: applied.body.previewId });
    assert.equal(ok.status, 200);
    assert.equal(f.writes.items.length, 2);
  });

  await test('runCsvImport: só quem gerou a prévia aplica; trava devolve busy', async () => {
    const f = await flow({ categories: [swords], items: [] }, {});
    const preview = await f.run({
      csv: CSV,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    const other = await f.run(
      { apply: true, previewId: preview.body.previewId },
      'u2'
    );
    assert.equal(other.body.reason, 'preview-expired');
    // A prévia do dono continua valendo.
    assert.equal(f.cache.previews.size, 1);
    f.cache.running = true;
    const busy = await f.run({
      csv: CSV,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    assert.equal(busy.status, 409);
    assert.equal(busy.body.reason, 'busy');
    f.cache.running = false;
    // A prévia do CSV não serve ao import do fórum (outro "kind").
    const mine = await f.run({
      apply: true,
      previewId: preview.body.previewId,
    });
    assert.equal(mine.status, 200);
  });

  await test('runCsvImport: erro tipado vira { error, reason } e libera a trava', async () => {
    const f = await flow({ categories: [], items: [] }, {});
    const r = await f.run({
      csv: 'Nome;X\n',
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    assert.equal(r.status, 400);
    assert.equal(r.body.reason, 'no-category-column');
    assert.equal(typeof r.body.error, 'string');
    assert.deepEqual(r.body.headers, ['Nome', 'X']);
    assert.equal(f.cache.running, false);
    const big = await f.run({
      csv: 'x'.repeat(1024 * 1024 + 1),
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    assert.equal(big.status, 413);
    assert.equal(big.body.reason, 'too-large');
  });

  await test('plan-changed: sem previewId novo se o plano mudado tem pendência', async () => {
    const state = { categories: [swords], items: [] as Doc[] };
    const f = await flow(state, {});
    const preview = await f.run({
      csv: 'Nome;Categoria do app\nX;Arcos\n',
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't17',
    });
    assert.equal(typeof preview.body.previewId, 'string');
    state.categories.push(
      category('t17:arcos-curtos', 'Arcos Curtos'),
      category('t17:arcos-longos', 'Arcos Longos')
    );
    const applied = await f.run({
      apply: true,
      previewId: preview.body.previewId,
    });
    assert.equal(applied.body.reason, 'plan-changed');
    assert.equal(applied.body.previewId, null);
    assert.equal(f.cache.previews.size, 0);
    assert.equal(f.writes.items.length, 0);
  });

  await test('runCsvImport: erro de validação não consome a prévia; falha do banco consome', async () => {
    const state = { categories: [swords], items: [] as Doc[] };
    const { models, writes } = fakeModels(state);
    let fail = false;
    const items = models.items as unknown as {
      bulkWrite: (ops: unknown[]) => Promise<unknown>;
    };
    const ok = items.bulkWrite;
    items.bulkWrite = async (ops) => {
      if (fail) throw Object.assign(new Error('dup'), { code: 11000 });
      return ok(ops);
    };
    const cache = createImportCache();
    const run = (b: Record<string, unknown>) =>
      runCsvImport({ body: b, cache, userId: 'u1', models });
    const sheet = {
      csv: 'Nome;Preço\nAdaga;5\n',
      mode: 'single',
      categoryKey: 't17:espadas',
      existing: 'update',
    };
    const preview = await run(sheet);
    const id = preview.body.previewId;
    assert.equal(typeof id, 'string');
    // A categoria some: erro tipado, a prévia continua valendo.
    state.categories.length = 0;
    const gone = await run({ apply: true, previewId: id });
    assert.equal(gone.body.reason, 'unknown-category');
    assert.equal(cache.previews.size, 1);
    state.categories.push(swords);
    // Falha do banco: lança e a prévia é consumida.
    fail = true;
    await assert.rejects(run({ apply: true, previewId: id }));
    assert.equal(cache.previews.size, 0);
    assert.equal(cache.running, false);
    const again = await run({ apply: true, previewId: id });
    assert.equal(again.body.reason, 'preview-expired');
    assert.equal(writes.items.length, 0);
    // Com sucesso: grava uma vez e consome.
    fail = false;
    const p2 = await run(sheet);
    const done = await run({ apply: true, previewId: p2.body.previewId });
    assert.equal(done.status, 200);
    assert.equal(cache.previews.size, 0);
    assert.equal(writes.items.length, 1);
  });

  await test('offShop do fórum não é casado por nome: vira item novo e avisa', () => {
    const gone = item(swords, 'Adaga', { offShop: true, price: 1 }, 'forum');
    const plan = many('Nome;Categoria do app;Preço\nAdaga;Espadas;5\n', {
      categories: [swords],
      items: [gone],
    });
    assert.equal(plan.report.totals.updated, 0);
    assert.equal(plan.report.totals.created, 1);
    assert.equal(plan.report.totals.offShopMatches, 1);
    assert.ok(plan.report.warnings.some((w) => /saiu da loja/.test(w)));
    const doc = (plan.itemOps[0] as { insertOne: { document: Doc } }).insertOne
      .document;
    assert.notEqual(doc.slug, gone.slug);
    // Com "pular existentes" também: o offShop não conta como existente.
    const skip = many(
      'Nome;Categoria do app;Preço\nAdaga;Espadas;5\n',
      { categories: [swords], items: [gone] },
      { existing: 'skip' }
    );
    assert.equal(skip.report.totals.created, 1);
    assert.equal(skip.report.totals.skipped, 0);
  });

  await test('sheetImpact: update que mexe no que a ficha lê é listado; preço não', () => {
    const old = item(
      swords,
      'Adaga',
      {
        price: 10,
        weapon: {
          damage: { count: 1, die: 4, abilities: [], bonus: 0 },
          range: null,
          extraRange: null,
          shots: null,
          reload: null,
        },
      },
      'forum'
    );
    const dmg = many('Nome;Categoria do app;Dano\nAdaga;Espadas;1d6\n', {
      categories: [swords],
      items: [old],
    });
    assert.equal(dmg.report.sheetImpact.length, 1);
    assert.deepEqual(dmg.report.sheetImpact[0], {
      key: 'forum:Adaga',
      name: 'Adaga',
      group: 'Espadas',
      fields: ['weapon'],
    });
    const price = many('Nome;Categoria do app;Preço\nAdaga;Espadas;99\n', {
      categories: [swords],
      items: [old],
    });
    assert.equal(price.report.totals.updated, 1);
    assert.deepEqual(price.report.sheetImpact, []);
    assert.deepEqual(many(CSV, EMPTY).report.sheetImpact, []);
  });

  await test('categoria nova só com linhas sem nome não é criada', () => {
    const plan = many(
      'Nome;Categoria do app;Preço\n;Tesouros;5\n  ;Tesouros;6\nAdaga;Espadas;1\n',
      { categories: [swords], items: [] }
    );
    assert.equal(plan.categoryDocs.length, 0);
    assert.equal(plan.report.totals.newCategories, 0);
    assert.equal(
      plan.report.categories.some((c) => c.isNew),
      false
    );
    assert.equal(
      plan.report.skippedRows.filter((r) => r.reason === 'no-name').length,
      2
    );
    assert.equal(plan.report.totals.created, 1);
  });

  await test('fingerprint: mesma entrada, mesmo hash; outra, outro', () => {
    const snap = { categories: [swords], items: [] };
    const a = many(CSV, snap);
    const b = many(CSV, snap);
    assert.equal(a.fingerprint, b.fingerprint);
    assert.notEqual(
      a.fingerprint,
      many(CSV.replace('5', '6'), snap).fingerprint
    );
  });

  console.log(`\n${passed} testes ok`);
  if (failed) process.exit(1);
})();
