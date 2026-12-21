/**
 * Importação por CSV contra o banco REAL, mas em coleções temporárias
 * (`zz_test_csv_*`); as de verdade nunca são lidas nem gravadas. Prova a
 * gravação, a proteção contra a reimportação do fórum e a trava compartilhada.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:item-csv-import:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import path from 'node:path';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

type Doc = Record<string, unknown>;
const V2 = path.join(process.cwd(), '__tests__', 'fixtures', 'items', 'v2');

async function main() {
  await connectDB();
  const { default: ItemSchema } = await import('../db/items/schema');
  const { default: EffectSchema } = await import('../db/itemEffects/schema');
  const { default: CategorySchema } =
    await import('../db/itemCategories/schema');
  const svc = await import('../services/itemImport.service');
  const run = await import('../services/itemImportRun');
  const csv = await import('../services/itemCsvImport.service');
  const cacheLib = await import('../services/itemImportCache');
  type IColumnDef = import('../lib/itemColumns').IColumnDef;

  const conn = mongoose.connection;
  const models = {
    items: conn.model('ZzCsvItem', ItemSchema, 'zz_test_csv_items'),
    effects: conn.model('ZzCsvEffect', EffectSchema, 'zz_test_csv_effects'),
    categories: conn.model(
      'ZzCsvCategory',
      CategorySchema,
      'zz_test_csv_categories'
    ),
  } as unknown as {
    items: Model<Doc>;
    effects: Model<Doc>;
    categories: Model<Doc>;
  };
  for (const m of Object.values(models)) {
    assert.ok(m.collection.name.startsWith('zz_test_csv_'), m.collection.name);
  }
  const wipe = async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void wipe().finally(() => process.exit(1)));
  }
  await wipe();
  for (const model of Object.values(models)) await model.init();

  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      passed += 1;
      console.log(`  ok  ${name}`);
    } catch (error) {
      console.error(`FAIL  ${name}\n`, error);
      process.exitCode = 1;
    }
  };

  try {
    const forumImport = async () => {
      const sources = await svc.loadItemSources({
        shops: ['t17'],
        fixturesDir: V2,
      });
      return svc.importItems(sources, { apply: true, models });
    };
    await forumImport();

    // Uma categoria do fórum com coluna de nome e de preço.
    const cats = (await models.categories
      .find({ topic: 't17' })
      .lean()) as Doc[];
    const target = cats.find((c) => {
      const defs = (c.columnDefs ?? []) as IColumnDef[];
      return (
        defs.some((d) => d.role === 'price') &&
        defs.some((d) => d.role === 'name')
      );
    }) as Doc;
    assert.ok(target, 'fixture sem categoria com preço');
    const defs = target.columnDefs as IColumnDef[];
    const priceLabel = defs.find((d) => d.role === 'price')!.label;
    const nameLabel = defs.find((d) => d.role === 'name')!.label;
    const forumItem = (await models.items
      .findOne({
        categoryKey: target.key,
        'source.source': 'forum',
      })
      .lean()) as Doc;
    assert.ok(forumItem);
    const before = (await models.items.countDocuments({})) as number;

    const cache = cacheLib.createImportCache();
    const go = (body: Doc, userId = 'zz-csv-user') =>
      csv.runCsvImport({ body, cache, userId, models });

    const sheet =
      `${nameLabel};Categoria do app;${priceLabel}\n` +
      `${String(forumItem.name)};${String(target.name)};12345\n` +
      `Item Novo CSV;${String(target.name)};77\n` +
      `Gema Rara;Tesouros do CSV;900\n`;
    const body = {
      csv: sheet,
      mode: 'many',
      existing: 'update',
      newCategoryShop: 't18',
    };

    await test('prévia não grava nada', async () => {
      const res = await go(body);
      assert.equal(res.status, 200);
      assert.equal(res.body.applied, false);
      assert.equal(await models.items.countDocuments({}), before);
      assert.equal(await models.categories.countDocuments({}), cats.length);
    });

    let appliedId = '';
    await test('aplicar grava item novo, categoria nova e atualização', async () => {
      const preview = await go(body);
      appliedId = String(preview.body.previewId);
      const res = await go({ apply: true, previewId: appliedId });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.applied, true);
      assert.equal(await models.items.countDocuments({}), before + 2);

      const created = (await models.items
        .findOne({ slug: 'item-novo-csv' })
        .lean()) as Doc;
      assert.deepEqual(created.source, {
        source: 'app',
        topic: 'csv',
        post: null,
        key: 'app:item-novo-csv',
      });
      assert.equal(created.shop, 't17');
      assert.equal(created.offShop, false);
      assert.equal(created.price, 77);
      assert.equal(String(created.categoryId), String(target._id));
      assert.equal(created.categoryKey, target.key);
      assert.deepEqual(created.curatedFields, []);

      const cat = (await models.categories
        .findOne({ key: 'app:tesouros-do-csv' })
        .lean()) as Doc;
      assert.ok(cat);
      assert.equal(cat.shop, 't18');
      assert.equal(cat.topic, 'app');
      assert.equal(cat.offShop, false);
      const gem = (await models.items
        .findOne({ slug: 'gema-rara' })
        .lean()) as Doc;
      assert.equal(String(gem.categoryId), String(cat._id));
      assert.equal(gem.price, 900);

      const updated = (await models.items
        .findOne({ _id: forumItem._id })
        .lean()) as Doc;
      assert.equal(updated.price, 12345);
      assert.ok((updated.curatedFields as string[]).includes('price'));
      assert.equal((updated.source as Doc).source, 'forum');
      // Não duplicou.
      assert.equal(
        await models.items.countDocuments({ name: forumItem.name }),
        1
      );
    });

    await test('a prévia aplicada não se aplica duas vezes', async () => {
      const again = await go({ apply: true, previewId: appliedId });
      assert.equal(again.status, 409);
      assert.equal(again.body.reason, 'preview-expired');
    });

    await test('reaplicar a mesma planilha não duplica e não muda nada', async () => {
      const preview = await go(body);
      const report = preview.body.report as {
        totals: { created: number; updated: number; unchanged: number };
        changed: boolean;
      };
      assert.equal(report.totals.created, 0);
      assert.equal(report.totals.updated, 0);
      assert.equal(report.totals.unchanged, 3);
      assert.equal(report.changed, false);
    });

    await test('reimportar o fórum respeita a edição da planilha e não toca o que é do app', async () => {
      const report = await forumImport();
      assert.ok(
        report.items.protected >= 1,
        'o preço editado deve constar como protegido'
      );
      const updated = (await models.items
        .findOne({ _id: forumItem._id })
        .lean()) as Doc;
      assert.equal(updated.price, 12345, 'a reimportação sobrescreveu o preço');
      const mine = (await models.items
        .findOne({ slug: 'item-novo-csv' })
        .lean()) as Doc;
      assert.equal(mine.price, 77);
      assert.equal(mine.offShop, false);
      const gem = (await models.items
        .findOne({ slug: 'gema-rara' })
        .lean()) as Doc;
      assert.equal(gem.offShop, false);
      const cat = (await models.categories
        .findOne({ key: 'app:tesouros-do-csv' })
        .lean()) as Doc;
      assert.equal(cat.offShop, false);
      assert.equal(await models.items.countDocuments({}), before + 2);
    });

    await test('trava: dois imports juntos, o segundo recebe busy; vale entre fórum e CSV', async () => {
      const c = cacheLib.createImportCache();
      const a = csv.runCsvImport({ body, cache: c, userId: 'u', models });
      const b = csv.runCsvImport({ body, cache: c, userId: 'u', models });
      const [ra, rb] = await Promise.all([a, b]);
      assert.equal(ra.status, 200);
      assert.equal(rb.status, 409);
      assert.equal(rb.body.reason, 'busy');
      assert.equal(c.running, false);

      const d = cacheLib.createImportCache();
      const forum = run.runImport({
        body: {},
        cache: d,
        userId: 'u',
        models,
        load: () => svc.loadItemSources({ shops: ['t17'], fixturesDir: V2 }),
      });
      const other = csv.runCsvImport({ body, cache: d, userId: 'u', models });
      const [rf, ro] = await Promise.all([forum, other]);
      assert.equal(rf.status, 200);
      assert.equal(ro.status, 409);
      assert.equal(ro.body.reason, 'busy');
      assert.equal(d.running, false);
    });

    await test('categoria nova sem seção válida é recusada sem gravar', async () => {
      const count = (await models.categories.countDocuments({})) as number;
      for (const shop of [undefined, 'app', 'zz-nao-existe']) {
        const res = await go({
          csv: 'Nome;Categoria do app\nX;Categoria Sem Secao\n',
          mode: 'many',
          existing: 'update',
          ...(shop ? { newCategoryShop: shop } : {}),
        });
        assert.equal(res.status, 400);
        assert.equal(res.body.reason, 'shop-required');
        assert.equal(res.body.error, 'Escolha a seção da categoria nova.');
      }
      assert.equal(await models.categories.countDocuments({}), count);
    });

    await test('o cache compartilhado é um só no processo', async () => {
      assert.equal(cacheLib.sharedImportCache(), cacheLib.sharedImportCache());
    });

    await test('chave duplicada no banco (corrida) falha sem gravar pela metade além do lote', async () => {
      const preview = await csv.planCsvImport(
        {
          csv: 'Nome;Categoria do app\nCorrida;Nova Corrida\n',
          mode: 'many',
          existing: 'update',
          newCategoryShop: 't17',
        },
        models
      );
      // Alguém cria a mesma categoria antes de gravar.
      await models.categories.create({
        ...preview.categoryDocs[0],
        _id: new mongoose.Types.ObjectId(),
      });
      await assert.rejects(
        csv.writeCsvPlan(preview, models),
        (e: { code?: number }) => e.code === 11000
      );
      assert.equal(await models.items.countDocuments({ slug: 'corrida' }), 0);
    });

    await test('falha no lote de itens não deixa a categoria nova criada (transação)', async () => {
      const conn = models.items.db as unknown as {
        getClient: () => import('mongodb').MongoClient;
      };
      const hello = await conn.getClient().db('admin').command({ hello: 1 });
      const transactional = Boolean(hello.setName) || hello.msg === 'isdbgrid';
      if (!transactional) {
        console.log('  (cluster sem transações: nota de código, teste pulado)');
        return;
      }
      const plan = await csv.planCsvImport(
        {
          csv: 'Nome;Categoria do app\nAtomico;Categoria Atomica\n',
          mode: 'many',
          existing: 'update',
          newCategoryShop: 't17',
        },
        models
      );
      assert.equal(plan.categoryDocs.length, 1);
      // Um item com o mesmo slug aparece antes de gravar (corrida de itens).
      await models.items.collection.insertOne({
        name: 'Atomico',
        slug: 'atomico',
        categoryKey: 'x:y',
        source: { source: 'app', topic: 'csv', post: null, key: 'app:atomico' },
      });
      await assert.rejects(
        csv.writeCsvPlan(plan, models),
        (e: { code?: number }) => e.code === 11000
      );
      assert.equal(
        await models.categories.countDocuments({ slug: 'categoria-atomica' }),
        0
      );
    });
  } finally {
    await wipe();
    for (const model of Object.values(models)) {
      await model.collection.drop().catch(() => undefined);
    }
    await disconnectDB();
  }
  console.log(`\n${passed} testes ok`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
