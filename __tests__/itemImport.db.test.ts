/**
 * Importação de itens contra o banco REAL, mas em coleções temporárias
 * (`zz_test_items`, `zz_test_itemeffects`, `zz_test_itemcategories`), apagadas
 * antes e depois: as coleções de verdade nunca são lidas nem gravadas. Lê as
 * fixtures de __tests__/fixtures/items. Roda com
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
  const svc = await import('../services/itemImport.service');

  const conn = mongoose.connection;
  const models = {
    items: conn.model('ZzTestItem', ItemSchema, 'zz_test_items'),
    effects: conn.model('ZzTestEffect', EffectSchema, 'zz_test_itemeffects'),
    categories: conn.model(
      'ZzTestCategory',
      CategorySchema,
      'zz_test_itemcategories'
    ),
  } as unknown as {
    items: Model<Doc>;
    effects: Model<Doc>;
    categories: Model<Doc>;
  };

  const wipe = async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void wipe().finally(() => process.exit(1)));
  }
  await wipe();
  for (const model of Object.values(models)) await model.init();

  try {
    const sources = await svc.loadItemSources({ offline: true });
    const run = (src = sources, apply = true) =>
      svc.importItems(src, { apply, models });
    const find = (slug: string) => models.items.findOne({ slug }).lean<Doc>();

    await test('dry-run não grava nada', async () => {
      const report = await run(sources, false);
      assert.equal(report.items.created, 371);
      assert.equal(await models.items.countDocuments(), 0);
      assert.equal(await models.effects.countDocuments(), 0);
    });

    await test('primeira importação cria categorias, efeitos e itens', async () => {
      const report = await run();
      assert.equal(report.items.created, 371);
      assert.equal(report.categories.created, 35);
      assert.ok(
        report.effects.created >= 270,
        `efeitos: ${report.effects.created}`
      );
      assert.equal(await models.items.countDocuments(), 371);
      assert.equal(await models.items.countDocuments({ shop: 't17' }), 155);
      assert.equal(await models.items.countDocuments({ shop: 't18' }), 32);
      assert.equal(await models.items.countDocuments({ shop: 't20' }), 75);
      assert.equal(await models.items.countDocuments({ shop: 't24' }), 102);
      assert.equal(await models.items.countDocuments({ shop: 't53' }), 6);
    });

    await test('importar de novo sem mudança dá 0 alterações', async () => {
      const report = await run();
      for (const r of [report.categories, report.effects, report.items]) {
        assert.equal(r.created, 0, r.label);
        assert.equal(r.updated, 0, r.label);
        assert.equal(r.offShop, 0, r.label);
        assert.equal(r.protected, 0, r.label);
      }
      assert.equal(report.items.unchanged, 370);
      assert.equal(report.items.appUntouched, 1);
      assert.equal(report.changed, false);
    });

    await test('mapa de rank: número vira letra e o original fica', async () => {
      const tainted = await find('tainted-ammo');
      assert.equal(tainted?.tier, 'B');
      assert.equal(tainted?.tierRaw, 5);
      const ranks = await models.items
        .find({ tierRaw: { $ne: null } })
        .select('tier tierRaw')
        .lean<{ tier: string; tierRaw: number }[]>();
      const expected = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'S'];
      assert.ok(ranks.length > 0);
      for (const r of ranks)
        assert.equal(r.tier, expected[Math.min(r.tierRaw, 8) - 1]);
      const sword = await find('longbow');
      assert.equal(sword?.tier, 'F');
      assert.equal(sword?.tierRaw, null);
    });

    await test('campo curado é protegido; o resto atualiza', async () => {
      await models.items.updateOne(
        { slug: 'longbow' },
        { $set: { price: 999, curatedFields: ['price'] } }
      );
      const changed = structuredClone(sources);
      for (const item of changed.items) {
        if (item.slug === 'longbow') {
          item.price = 150;
          item.availability = 1;
        }
      }
      const report = await run(changed);
      assert.equal(report.items.updated, 1);
      assert.equal(report.items.blockedFields, 1);
      const doc = await find('longbow');
      assert.equal(doc?.price, 999);
      assert.equal(doc?.availability, 1);

      // Volta ao texto original: o campo livre acompanha, o curado segue.
      const back = await run();
      assert.equal(back.items.updated, 1);
      assert.equal((await find('longbow'))?.availability, 93);

      // Agora só o campo curado difere: conta como protegido, sem gravar.
      const quiet = await run();
      assert.equal(quiet.items.updated, 0);
      assert.equal(quiet.items.protected, 1);
      assert.deepEqual(quiet.items.protectedList, ['Longbow']);
      assert.equal(quiet.changed, false);
      assert.equal((await find('longbow'))?.price, 999);
    });

    await test('item que some da fonte vira offShop e volta depois', async () => {
      const without = structuredClone(sources);
      without.items = without.items.filter((i) => i.slug !== 'silver-bow');
      const gone = await run(without);
      assert.equal(gone.items.offShop, 1);
      assert.equal(await models.items.countDocuments(), 371);
      assert.equal((await find('silver-bow'))?.offShop, true);

      const stable = await run(without);
      assert.equal(
        stable.items.offShop,
        0,
        'já estava fora: não conta de novo'
      );

      const back = await run();
      assert.equal(back.items.restored, 1);
      assert.equal((await find('silver-bow'))?.offShop, false);
    });

    await test('item de origem app não é tocado', async () => {
      const dado = await find('dado-oogie-boogie');
      assert.equal((dado?.source as Doc).source, 'app');
      assert.equal(dado?.icon, null);
      await models.items.updateOne(
        { slug: 'dado-oogie-boogie' },
        { $set: { description: 'editado no app', price: 77 } }
      );
      const report = await run();
      assert.equal(report.items.updated, 0);
      assert.equal(report.items.appUntouched, 1);
      const after = await find('dado-oogie-boogie');
      assert.equal(after?.description, 'editado no app');
      assert.equal(after?.price, 77);

      // Mesmo sumido da lista de fontes, o item do app não vira offShop.
      const without = structuredClone(sources);
      without.items = without.items.filter((i) => i.source !== 'app');
      const gone = await run(without);
      assert.equal(gone.items.offShop, 0);
      assert.equal((await find('dado-oogie-boogie'))?.offShop, false);
    });

    await test('a referência a efeito resolve pela chave exata', async () => {
      const killer = await find('killer-bow');
      const ref = (killer?.effects as Doc[]).find((e) => e.type === 'ref');
      assert.equal(ref?.effectId, 'efeitosRanged.perseguidora');
      const def = await models.effects
        .findOne({ key: ref?.effectId })
        .lean<Doc>();
      assert.equal(def?.name, 'Perseguidora');
      assert.equal(def?.scope, 'efeitosRanged');
      assert.ok(String(def?.description).length > 10);

      // Toda referência resolvida aponta para um efeito que existe.
      const withRefs = await models.items
        .find({ 'effects.type': 'ref' })
        .lean<{ effects: Doc[] }[]>();
      const keys = new Set(
        (
          await models.effects.find().select('key').lean<{ key: string }[]>()
        ).map((e) => e.key)
      );
      let resolved = 0;
      for (const item of withRefs) {
        for (const e of item.effects) {
          if (e.type === 'ref' && e.effectId) {
            assert.ok(keys.has(String(e.effectId)), String(e.effectId));
            resolved += 1;
          }
        }
      }
      assert.ok(resolved > 50, `refs resolvidas: ${resolved}`);
    });

    await test('colisão de nome entre categorias e dados de arma/armadura', async () => {
      assert.ok(await find('valiant-rifle'));
      assert.ok(await find('valiant-pistola'));
      const rifle = await find('valiant-rifle');
      assert.equal(rifle?.kind, 'weapon');
      assert.deepEqual(rifle?.slots, ['hand', 'offhand']);
      assert.ok((rifle?.weapon as Doc).damage);
      const ammo = await models.items.findOne({ kind: 'ammo' }).lean<Doc>();
      assert.equal(ammo?.packSize, 10);
      const shield = await models.items.findOne({ kind: 'shield' }).lean<Doc>();
      assert.deepEqual(shield?.slots, ['offhand']);
    });

    await test('armas de fogo recebem rank por linha', async () => {
      const expected: [string, string, number][] = [
        ['espingarda-de-treinamento', 'F', 1],
        ['bacamarte', 'E', 2],
        ['espingarda', 'D', 3],
        ['espingarda-de-caca', 'C', 4],
        ['espingarda-serrada', 'B', 5],
        ['espingarda-machina', 'A', 6],
        ['mosquete', 'S', 7],
        ['lanca-chamas', 'S', 11],
      ];
      for (const [slug, tier, raw] of expected) {
        const doc = await find(slug);
        assert.equal(doc?.tier, tier, slug);
        assert.equal(doc?.tierRaw, raw, slug);
      }
    });

    await test('Caneleiras ficam no catálogo; nenhuma categoria vem ignorada', async () => {
      assert.ok(
        await models.categories.countDocuments({ key: 't17:caneleiras' })
      );
      // O filtro de `ignored` vive em loadItemSources; aqui só confirma que
      // nenhuma categoria vinda do fórum está ignorada hoje.
      assert.equal(sources.categories.filter((c) => c.ignored).length, 0);
    });

    await test('colisão com slug de item do app sufixa sem derrubar o apply', async () => {
      // O app já tem um item com o slug que o fórum vai criar.
      await models.items.deleteOne({ slug: 'silver-bow' });
      await models.items.collection.insertOne({
        name: 'Silver Bow do app',
        slug: 'silver-bow',
        kind: 'weapon',
        categoryId: new mongoose.Types.ObjectId(),
        categoryKey: 'app:x',
        categoryName: 'X',
        shop: 'app',
        source: {
          source: 'app',
          topic: 'app',
          post: null,
          key: 'app:silver-bow',
        },
        curatedFields: [],
        offShop: false,
      });
      const first = await run();
      assert.equal(first.items.created, 1);
      const forum = await models.items
        .findOne({ 'source.source': 'forum', name: 'Silver Bow' })
        .lean<Doc>();
      assert.equal(forum?.slug, 'silver-bow-2');
      assert.equal((await find('silver-bow'))?.name, 'Silver Bow do app');

      // Idempotente: a segunda vez não muda nada.
      const second = await run();
      assert.equal(second.items.created, 0);
      assert.equal(second.items.updated, 0);
      assert.equal(second.changed, false);
    });

    await test('grimório guarda feitiços com círculo vazio; serviço é kind service', async () => {
      const grimoire = await models.items
        .findOne({ kind: 'grimoire' })
        .lean<Doc>();
      const spells = grimoire?.contents as Doc[];
      assert.ok(spells.length > 0);
      assert.ok(spells.every((s) => s.circle === null));
      assert.ok(await models.items.countDocuments({ kind: 'service' }));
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
