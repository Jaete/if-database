/**
 * Services de item contra o banco REAL, mas em coleções temporárias
 * (`zz_test_svc_*`): os modelos `Item`, `ItemEffect` e `ItemCategory` são
 * registrados sobre elas ANTES de importar os services, que usam os singletons.
 * As coleções de verdade nunca são lidas nem gravadas. Roda com
 * `ALLOW_DB_TESTS=1 npm run test:items:db`; sem a variável, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

type Doc = Record<string, unknown>;

async function main() {
  await connectDB();
  const { default: ItemSchema } = await import('../db/items/schema');
  const { default: EffectSchema } = await import('../db/itemEffects/schema');
  const { default: CategorySchema } =
    await import('../db/itemCategories/schema');

  const conn = mongoose.connection;
  const models = {
    items: conn.model('Item', ItemSchema, 'zz_test_svc_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_svc_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_svc_categories'
    ),
  } as unknown as {
    items: Model<Doc>;
    effects: Model<Doc>;
    categories: Model<Doc>;
  };
  for (const m of Object.values(models)) {
    assert.ok(m.collection.name.startsWith('zz_test_svc_'), m.collection.name);
  }

  const items = await import('../services/item.service');
  const effects = await import('../services/itemEffect.service');
  const cats = await import('../services/itemCategory.service');
  const importer = await import('../services/itemImport.service');
  // Os services têm de estar de fato sobre as coleções temporárias.
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_svc_items'
  );

  const wipe = async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void wipe().finally(() => process.exit(1)));
  }
  await wipe();
  for (const model of Object.values(models)) await model.init();

  try {
    const sources = await importer.loadItemSources({
      offline: true,
      allowPaused: true,
    });
    await importer.importItems(sources, { apply: true });
    const reimport = (src = sources) =>
      importer.importItems(src, { apply: true });
    const find = (slug: string) => models.items.findOne({ slug }).lean<Doc>();

    await test('createItem deriva a categoria e falha se ela não existe', async () => {
      const category = await models.categories
        .findOne({ key: 't17:arcos' })
        .lean<Doc & { _id: mongoose.Types.ObjectId }>();
      assert.ok(category);
      const created = await items.createItem({
        name: 'Arco de Teste',
        kind: 'weapon',
        categoryId: category._id as never,
      });
      assert.equal(created.categoryKey, 't17:arcos');
      assert.equal(created.categoryName, category.name);
      assert.equal(created.source.source, 'app');
      await assert.rejects(
        items.createItem({
          name: 'Sem Categoria',
          kind: 'weapon',
          categoryId: new mongoose.Types.ObjectId() as never,
        }),
        /Categoria não encontrada/
      );
    });

    await test('editar item do fórum cura o campo, inclusive por caminho', async () => {
      const updated = await items.updateItem('longbow', {
        price: 999,
        'weapon.range': '99m',
        curatedFields: [],
      } as never);
      assert.deepEqual([...(updated?.curatedFields ?? [])].sort(), [
        'price',
        'weapon',
      ]);
      const changed = structuredClone(sources);
      for (const item of changed.items) {
        if (item.slug === 'longbow') item.price = 150;
      }
      const report = await reimport(changed);
      assert.equal(report.items.updated, 0);
      assert.equal((await find('longbow'))?.price, 999);
      await reimport();
    });

    await test('devolver ao fórum volta a atualizar', async () => {
      await items.releaseItemField('longbow', 'price');
      const doc = await find('longbow');
      assert.deepEqual(doc?.curatedFields, ['weapon']);
      const report = await reimport();
      assert.equal(report.items.updated, 1);
      assert.equal(
        (await find('longbow'))?.price,
        sources.items.find((i) => i.slug === 'longbow')?.price
      );
      // Caminho pontilhado também devolve (vale o primeiro segmento).
      await items.releaseItemField('longbow', 'weapon.range');
      assert.deepEqual((await find('longbow'))?.curatedFields, []);
    });

    await test('offShop da staff é respeitado; sumiço do fórum continua valendo', async () => {
      await items.updateItem('silver-bow', { offShop: true });
      assert.deepEqual((await find('silver-bow'))?.curatedFields, ['offShop']);
      const report = await reimport();
      assert.equal(report.items.restored, 0);
      assert.equal((await find('silver-bow'))?.offShop, true);

      await items.updateItem('longbow', { offShop: false });
      const without = structuredClone(sources);
      without.items = without.items.filter((i) => i.slug !== 'longbow');
      const gone = await reimport(without);
      assert.equal(gone.items.offShop, 1);
      assert.equal((await find('longbow'))?.offShop, true);
      await reimport();
    });

    await test('editar item do app não cura nada e a importação não o toca', async () => {
      const updated = await items.updateItem('dado-oogie-boogie', {
        price: 5,
      });
      assert.equal(updated?.price, 5);
      assert.deepEqual(updated?.curatedFields, []);
      await reimport();
      assert.equal((await find('dado-oogie-boogie'))?.price, 5);
      assert.equal(await items.updateItem('nao-existe', { price: 1 }), null);
    });

    await test('efeitos e categorias: chave normalizada, cura e devolução', async () => {
      const created = await effects.createItemEffect({
        scope: 'efeitosRanged',
        section: 'Teste',
        name: 'Jato D’Água Forte',
      });
      assert.equal(created.key, 'efeitosRanged.jatoDAguaForte');

      const effect = await models.effects
        .findOne({ 'source.source': 'forum' })
        .lean<Doc>();
      const key = String(effect?.key);
      const upd = await effects.updateItemEffect(key, { description: 'x' });
      assert.deepEqual(upd?.curatedFields, ['description']);
      const back = await effects.releaseItemEffectField(key, 'description');
      assert.deepEqual(back?.curatedFields, []);

      const cat = await cats.updateItemCategory('t17:arcos', {
        description: 'editada',
      });
      assert.deepEqual(cat?.curatedFields, ['description']);
      const rel = await cats.releaseItemCategoryField(
        't17:arcos',
        'description'
      );
      assert.deepEqual(rel?.curatedFields, []);
    });

    await test('espelho: editar extra[alcance/propriedades/quantidade] atualiza os campos tipados', async () => {
      const catalog = await import('../services/itemCatalog.service');
      const col = (
        id: string,
        label: string,
        role: string | null,
        type = 'text'
      ) => ({
        id,
        label,
        role,
        type,
        required: role === 'name',
        table: true,
        sortable: true,
        filterable: false,
        searchable: true,
      });
      const category = await models.categories.create({
        name: 'zz mirror',
        slug: 'zz-mirror',
        key: 'zz:mirror',
        topic: 'zz',
        kind: 'weapon',
        properties: ['Munição'],
        columns: [],
        columnDefs: [
          col('nome', 'Nome', 'name'),
          col('dano', 'Dano', 'damage'),
          col('alc', 'Alcance', 'range'),
          col('prop', 'Propriedades', 'properties'),
          col('qtd', 'Quantidade', 'packSize', 'number'),
        ],
        source: { source: 'app', topic: 'zz', post: null, key: 'zz:mirror' },
      });
      const created = await catalog.createItemFromInput({
        name: 'zz espelho',
        kind: 'weapon',
        categoryId: String(category._id),
        damageRaw: 'd8',
        price: 10,
        extra: { alc: '10m', prop: 'Leve', qtd: 5 },
      });
      assert.equal(created.packSize, 5);
      assert.deepEqual(created.properties, ['Leve', 'Munição']);
      const slug = String(created.slug);
      const edited = await catalog.updateItemFromInput(slug, {
        extra: { alc: '30m', prop: 'Pesada, Leve', qtd: 8 },
      });
      assert.equal(edited?.weapon?.range, '30m');
      assert.deepEqual(edited?.properties, ['Pesada', 'Leve', 'Munição']);
      assert.equal(edited?.packSize, 8);
      await assert.rejects(
        catalog.updateItemFromInput(slug, { extra: { alc: '30m', qtd: 'x' } }),
        /Quantidade/
      );
      const cleared = await catalog.updateItemFromInput(slug, {
        extra: { prop: 'Pesada' },
      });
      assert.equal(cleared?.packSize, null);
      assert.equal(cleared?.weapon?.range, null);
      const createdV = await catalog.createItemFromInput({
        name: 'zz versatil',
        kind: 'weapon',
        categoryId: String(category._id),
        damageRaw: '1D8+1',
        price: 10,
      });

      const slugV = String(createdV.slug);
      const two = await catalog.updateItemFromInput(slugV, {
        damageRaw: '1D8+1/1D10 Cortante',
      });
      assert.equal(two?.weapon?.damage.bonus, 1);
      assert.equal(two?.weapon?.twoHand?.die, 10);
      assert.equal(two?.weapon?.twoHand?.bonus, 0);
      const one = await catalog.updateItemFromInput(slugV, {
        damageRaw: '1D8+1',
      });
      assert.ok(one?.weapon && !('twoHand' in one.weapon));
      await assert.rejects(
        catalog.updateItemFromInput(slugV, {
          weapon: { damage: one?.weapon?.damage, twoHand: { die: 'x' } },
        }),
        /Arma inválida/
      );
    });
  } finally {
    await wipe();
    for (const model of Object.values(models)) {
      await model.collection.drop().catch(() => undefined);
    }
    await disconnectDB();
  }
  console.log(`\n${passed} passou${process.exitCode ? ' (com falhas)' : ''}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
