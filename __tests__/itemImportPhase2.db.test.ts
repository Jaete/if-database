/**
 * Fase 2 do importador de itens (reimportação que respeita a curadoria) contra o
 * banco REAL, em coleções temporárias (`zz_test_p2_*`): os modelos `Item`,
 * `ItemEffect` e `ItemCategory` são registrados sobre elas ANTES de importar os
 * services, que usam os singletons. As coleções de verdade nunca são lidas nem
 * gravadas. Roda com `ALLOW_DB_TESTS=1 npm run test:items:db`; sem a variável,
 * recusa.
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
    items: conn.model('Item', ItemSchema, 'zz_test_p2_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_p2_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_p2_categories'
    ),
  } as unknown as {
    items: Model<Doc>;
    effects: Model<Doc>;
    categories: Model<Doc>;
  };
  for (const m of Object.values(models)) {
    assert.ok(m.collection.name.startsWith('zz_test_p2_'), m.collection.name);
  }

  const importer = await import('../services/itemImport.service');
  const catalog = await import('../services/itemCatalog.service');
  const itemService = await import('../services/item.service');
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_p2_items'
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
    const legacy = await importer.loadItemSources({
      offline: true,
      allowPaused: true,
    });
    const v2 = await importer.loadItemSources({
      fixturesDir: path.join(__dirname, 'fixtures', 'items', 'v2'),
      shops: ['t17'],
    });
    const run = (src = v2, apply = true) =>
      importer.importItems(src, { apply });
    const find = (slug: string) => models.items.findOne({ slug }).lean<Doc>();
    const category = (key: string) =>
      models.categories.findOne({ key }).lean<Doc>();
    const columnOf = (report: Awaited<ReturnType<typeof run>>, key: string) => {
      const entry = report.columns.find((c) => c.key === key);
      assert.ok(entry, key);
      return entry;
    };
    // The forum value of a cell, edited in the source (the forum "changed").
    const withCell = (
      slug: string,
      itemName: string,
      header: string,
      value: string,
      base = v2
    ) => {
      const src = structuredClone(base);
      const cat = src.categories.find((c) => c.slug === slug);
      assert.ok(cat, slug);
      const at = cat.headers.indexOf(header);
      assert.ok(at >= 0, header);
      const item = src.items.find(
        (i) => i.categorySlug === slug && i.name === itemName
      );
      assert.ok(item, itemName);
      item.cells = (item.cells ?? []).map((c, i) => (i === at ? value : c));
      return src;
    };

    await run(legacy);
    const t20Before = JSON.stringify(
      await models.categories.find({ topic: 't20' }).sort({ key: 1 }).lean()
    );
    const first = await run(v2);
    const SWORD = 'Espada Longa de Ferro';
    const SWORD2 = 'Espada Longa de Aço';

    await test('v2 sobre o banco legado: categorias do t17 criadas com as colunas inferidas', async () => {
      // espadas já existia (do t17 legado, sem colunas salvas); municoes é nova.
      assert.equal(columnOf(first, 't17:espadas').action, 'write');
      assert.equal(columnOf(first, 't17:municoes').action, 'create');
      const defs = (await category('t17:espadas'))?.columnDefs as Doc[];
      assert.equal(defs.length, 10);
      assert.equal(
        (await models.items.countDocuments({ shop: 't17', offShop: false })) >
          0,
        true
      );
    });

    await test('item novo do formato novo traz as células por coluna; o fingerprint ignora', async () => {
      const created = first.items.details.filter(
        (d) => d.status === 'created' && d.categoryKey === 't17:municoes'
      );
      assert.ok(created.length > 0);
      const ids = columnOf(first, 't17:municoes').columns.map((c) => c.id);
      for (const row of created) {
        assert.ok(row.cells, row.key);
        assert.deepEqual(Object.keys(row.cells).sort(), [...ids].sort());
        for (const text of Object.values(row.cells)) {
          assert.ok(text.length > 0 && text.length <= 120, text);
        }
      }
      // Uma coluna com papel (nome) vem do campo tipado.
      const nameCol = columnOf(first, 't17:municoes').columns.find(
        (c) => c.role === 'name'
      );
      assert.ok(nameCol);
      assert.equal(created[0].cells?.[nameCol.id], created[0].name);
      // Updated rows e itens de loja legada não carregam células.
      assert.ok(
        first.items.details
          .filter((d) => d.status !== 'created' || !d.categoryKey)
          .every((d) => !d.cells)
      );
      const { fingerprintOf } =
        await import('../services/itemImportFingerprint');
      const stripped = structuredClone(first);
      for (const d of stripped.items.details) {
        delete d.cells;
        delete d.categoryKey;
      }
      assert.equal(fingerprintOf(first), fingerprintOf(stripped));
      assert.equal(fingerprintOf(first), fingerprintOf(structuredClone(first)));
    });

    await test('reimportar sem mudança: 0 alterações e colunas unchanged', async () => {
      const again = await run(v2);
      assert.equal(again.changed, false);
      assert.ok(again.columns.every((c) => c.action === 'unchanged'));
      assert.equal(again.items.updated + again.categories.updated, 0);
    });

    await test('staff edita uma célula: só extra.<id> é curado e a importação a respeita', async () => {
      const before = (await find('espada-longa-de-ferro')) as Doc;
      const extra = before.extra as Doc;
      await catalog.updateItemFromInput('espada-longa-de-ferro', {
        extra: { ...extra, durabilidadeEPeso: 'staff 99' },
      });
      const doc = (await find('espada-longa-de-ferro')) as Doc;
      assert.deepEqual([...(doc.curatedFields as string[])].sort(), [
        'extra.durabilidadeEPeso',
      ]);
      const src = withCell(
        'espadas',
        SWORD2,
        'Durabilidade e Peso',
        '88 | 8kg',
        withCell('espadas', SWORD, 'Durabilidade e Peso', '77 | 7kg')
      );
      const dry = await run(src, false);
      const detail = dry.items.details.find((d) => d.name === SWORD);
      assert.equal(detail?.status, 'protected');
      await run(src);
      const after = (await find('espada-longa-de-ferro')) as Doc;
      assert.equal((after.extra as Doc).durabilidadeEPeso, 'staff 99');
      const sibling = (await find('espada-longa-de-aco')) as Doc;
      assert.equal((sibling.extra as Doc).durabilidadeEPeso, '88 | 8kg');
      // Back to the original forum text: the sibling follows it again.
      await run(v2);
    });

    await test('curar o alcance congela weapon e a célula juntos (espelho)', async () => {
      const slug = 'espada-longa-de-aco';
      const before = (await find(slug)) as Doc;
      await catalog.updateItemFromInput(slug, {
        extra: { ...(before.extra as Doc), alcance: '2m' },
      });
      const doc = (await find(slug)) as Doc;
      assert.equal((doc.weapon as Doc).range, '2m');
      assert.deepEqual([...(doc.curatedFields as string[])].sort(), [
        'extra.alcance',
        'weapon',
      ]);
      const dry = await run(v2, false);
      assert.equal(
        dry.items.details.find((d) => d.name === SWORD2)?.status,
        'protected'
      );
      await run(v2);
      assert.equal(
        ((await find(slug)) as Doc).weapon &&
          (((await find(slug)) as Doc).weapon as Doc).range,
        '2m'
      );
    });

    await test('releaseToForum aceita extra.<id> e não quebra os outros campos', async () => {
      await itemService.releaseItemField(
        'espada-longa-de-ferro',
        'extra.durabilidadeEPeso'
      );
      assert.deepEqual(
        ((await find('espada-longa-de-ferro')) as Doc).curatedFields,
        []
      );
      await run(v2);
      assert.equal(
        (((await find('espada-longa-de-ferro')) as Doc).extra as Doc)
          .durabilidadeEPeso,
        '12 | 1,5kg'
      );
      await itemService.releaseItemField('espada-longa-de-aco', 'weapon.range');
      assert.deepEqual(
        ((await find('espada-longa-de-aco')) as Doc).curatedFields,
        ['extra.alcance']
      );
      await itemService.releaseItemField(
        'espada-longa-de-aco',
        'extra.alcance'
      );
      await run(v2);
      assert.equal(
        (((await find('espada-longa-de-aco')) as Doc).weapon as Doc).range,
        '1m'
      );
    });

    await test('extra legado (congela tudo): devolver uma célula expande para as outras', async () => {
      const slug = 'espada-longa-de-ferro';
      await models.items.updateOne(
        { slug },
        { $set: { curatedFields: ['extra'] } }
      );
      await itemService.releaseItemField(slug, 'extra.disponibilidade');
      const fields = ((await find(slug)) as Doc).curatedFields as string[];
      assert.ok(!fields.includes('extra'));
      assert.ok(!fields.includes('extra.disponibilidade'));
      assert.ok(fields.includes('extra.categoria'));
      await models.items.updateOne({ slug }, { $set: { curatedFields: [] } });
    });

    await test('extra legado: devoluções simultâneas não perdem curadoria', async () => {
      const slug = 'espada-longa-de-ferro';
      await models.items.updateOne(
        { slug },
        { $set: { curatedFields: ['extra'] } }
      );
      const cells = Object.keys(((await find(slug)) as Doc).extra as Doc);
      assert.ok(cells.length >= 3);
      const [a, b] = cells;
      await Promise.all([
        itemService.releaseItemField(slug, `extra.${a}`),
        itemService.releaseItemField(slug, `extra.${b}`),
      ]);
      const fields = ((await find(slug)) as Doc).curatedFields as string[];
      assert.ok(!fields.includes('extra'));
      assert.ok(!fields.includes(`extra.${a}`));
      assert.ok(!fields.includes(`extra.${b}`));
      for (const c of cells.slice(2)) assert.ok(fields.includes(`extra.${c}`));
      await models.items.updateOne({ slug }, { $set: { curatedFields: [] } });
    });

    await test('chave criada no app e célula inválida: preservadas; célula vazia apaga', async () => {
      await models.items.updateOne(
        { slug: 'espada-longa-de-ferro' },
        { $set: { 'extra.doApp': 'meu' } }
      );
      // Colunas curadas: o tipo number fica, mesmo com a célula inválida.
      await models.categories.updateOne(
        { key: 't17:municoes' },
        { $addToSet: { curatedFields: 'columnDefs' } }
      );
      const src = withCell(
        'municoes',
        'Flechas Convencionais',
        'Peso do Pacote',
        'muito'
      );
      const before = (await find('flechas-convencionais')) as Doc;
      assert.equal((before.extra as Doc).pesoDoPacote, 600);
      const report = await run(src);
      assert.ok(
        report.cellWarnings.some((w) => /Flechas Convencionais/.test(w))
      );
      const after = (await find('flechas-convencionais')) as Doc;
      assert.equal((after.extra as Doc).pesoDoPacote, 600);
      assert.equal(
        (((await find('espada-longa-de-ferro')) as Doc).extra as Doc).doApp,
        'meu'
      );
      const empty = withCell(
        'municoes',
        'Flechas Convencionais',
        'Peso do Pacote',
        '-'
      );
      await run(empty);
      assert.equal(
        'pesoDoPacote' in
          (((await find('flechas-convencionais')) as Doc).extra as Doc),
        false
      );
      await run(v2);
      assert.equal(
        (((await find('flechas-convencionais')) as Doc).extra as Doc)
          .pesoDoPacote,
        600
      );
      await models.categories.updateOne(
        { key: 't17:municoes' },
        { $pull: { curatedFields: 'columnDefs' } }
      );
    });

    await test('staff renomeia e exclui colunas: curada, kept com diff, nada some e ids se mantêm', async () => {
      const saved = (await category('t17:arcos'))?.columnDefs as Doc[];
      const edited = saved
        .filter((d) => d.id !== 'disponibilidade')
        .map((d) =>
          d.id === 'categoria' ? { ...d, label: 'Classe (staff)' } : d
        );
      await catalog.updateCategoryFromInput(
        't17:arcos',
        { columnDefs: edited },
        { confirm: true }
      );
      const cat = (await category('t17:arcos')) as Doc;
      assert.ok((cat.curatedFields as string[]).includes('columnDefs'));
      const report = await run(v2);
      const entry = columnOf(report, 't17:arcos');
      assert.equal(entry.action, 'kept');
      // "Disponibilidade" já existia na importação anterior: removida pela staff.
      assert.deepEqual(entry.diff.added, []);
      assert.deepEqual(entry.diff.missing, []);
      assert.equal(
        report.categories.updated,
        0,
        JSON.stringify(
          report.categories.details.filter((d) => d.status !== 'unchanged')
        )
      );
      const after = (await category('t17:arcos'))?.columnDefs as Doc[];
      assert.deepEqual(after, edited);
      assert.equal(
        entry.columns.find((c) => c.id === 'categoria')?.label,
        'Classe (staff)'
      );
      // A coluna removida não volta aos itens.
      const bow = (await models.items
        .findOne({ categoryKey: 't17:arcos' })
        .lean<Doc>()) as Doc;
      assert.equal('disponibilidade' in (bow.extra as Doc), false);

      // Se o fórum ganhar um cabeçalho que a staff não tem: avisa, não adiciona.
      await models.categories.updateOne(
        { key: 't17:arcos' },
        { $pull: { columns: 'Disponibilidade' } }
      );
      const noted = columnOf(await run(v2, false), 't17:arcos');
      assert.deepEqual(noted.diff.added, ['Disponibilidade']);
      await models.categories.updateOne(
        { key: 't17:arcos' },
        {
          $set: {
            columns: (
              v2.categories.find((c) => c.slug === 'arcos') as {
                headers: string[];
              }
            ).headers,
          },
        }
      );
    });

    await test('colunas importadas (não curadas): ids salvos preservados quando as chaves mudam', async () => {
      const key = 't17:machados';
      const saved = (await category(key))?.columnDefs as Doc[];
      const renamed = saved.map((d) =>
        d.id === 'categoria' ? { ...d, id: 'classeArma' } : d
      );
      // As chaves dos itens acompanham o id salvo, como depois de uma importação antiga.
      await models.categories.updateOne(
        { key },
        { $set: { columnDefs: renamed } }
      );
      const dry = columnOf(await run(v2, false), key);
      assert.equal(dry.action, 'unchanged');
      assert.ok(dry.columns.some((c) => c.id === 'classeArma'));
      assert.ok(!dry.columns.some((c) => c.id === 'categoria'));
      await models.items.updateMany(
        { categoryKey: key },
        { $rename: { 'extra.categoria': 'extra.classeArma' } }
      );
      const report = await run(v2);
      assert.equal(report.changed, false);
      assert.equal(
        await models.items.countDocuments({
          categoryKey: key,
          'extra.categoria': { $exists: true },
        }),
        0
      );
      assert.ok(
        (await models.items.countDocuments({
          categoryKey: key,
          'extra.classeArma': { $exists: true },
        })) > 0
      );
    });

    await test('coluna nova no fórum é adicionada (não curada); coluna que sumiu vai para o diff', async () => {
      const key = 't17:adagas-e-facas';
      const saved = (await category(key))?.columnDefs as Doc[];
      await models.categories.updateOne(
        { key },
        {
          $set: {
            columnDefs: [
              ...saved.filter((d) => d.id !== 'disponibilidade'),
              {
                ...saved[0],
                id: 'velha',
                label: 'Velha',
                role: null,
                forumHeader: 'Velha',
              },
            ],
          },
        }
      );
      const dry = columnOf(await run(v2, false), key);
      assert.equal(dry.action, 'update');
      assert.deepEqual(
        dry.diff.missing.map((m) => m.id),
        ['velha']
      );
      await run(v2);
      const defs = (await category(key))?.columnDefs as Doc[];
      assert.ok(defs.some((d) => d.id === 'disponibilidade'));
      assert.ok(!defs.some((d) => d.id === 'velha'));
      assert.equal((await run(v2)).changed, false);
    });

    await test('a loja legada fica como estava', async () => {
      const t20After = JSON.stringify(
        await models.categories.find({ topic: 't20' }).sort({ key: 1 }).lean()
      );
      assert.equal(t20After, t20Before);
      assert.equal(
        await models.categories.countDocuments({
          topic: { $ne: 't17' },
          columnDefs: { $exists: true },
        }),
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
  console.log(`\n${passed} passou${process.exitCode ? ' (com falhas)' : ''}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
