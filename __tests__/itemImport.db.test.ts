/**
 * Importação de itens contra o banco REAL, mas em coleções temporárias
 * (`zz_test_items`, `zz_test_itemeffects`, `zz_test_itemcategories`), apagadas
 * antes e depois: as coleções de verdade nunca são lidas nem gravadas. Lê as
 * fixtures de __tests__/fixtures/items. Roda com
 * `ALLOW_DB_TESTS=1 npm run test:items:db`; sem a variável, recusa.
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
  const { default: ShopSchema } = await import('../db/itemShops/schema');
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
    itemShops: conn.model('ZzTestShop', ShopSchema, 'zz_test_itemshops'),
  } as unknown as {
    itemShops: Model<Doc>;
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
    const sources = await svc.loadItemSources({
      offline: true,
      allowPaused: true,
    });
    const run = (src = sources, apply = true) =>
      svc.importItems(src, { apply, models });
    const find = (slug: string) => models.items.findOne({ slug }).lean<Doc>();

    await test('dry-run não grava nada', async () => {
      const report = await run(sources, false);
      assert.equal(report.items.created, 371);
      assert.equal(await models.items.countDocuments(), 0);
      assert.equal(await models.effects.countDocuments(), 0);
      // A prévia também não cria a seção Eventos.
      assert.equal(await models.itemShops.countDocuments(), 0);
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

    await test('importação completa cria a seção Eventos, categoria e item nela', async () => {
      const shops = await models.itemShops.find().lean<Doc[]>();
      assert.equal(shops.length, 1);
      assert.equal(shops[0].key, 'shop-eventos');
      assert.equal(shops[0].name, 'Eventos');
      assert.equal(shops[0].label, 'Eventos');
      const dado = await find('dado-oogie-boogie');
      assert.equal(dado?.shop, 'shop-eventos');
      // O marcador de curadoria segue sendo o source 'app'.
      assert.equal((dado?.source as Doc).topic, 'app');
      const cat = await models.categories
        .findOne({ slug: 'itens-de-evento' })
        .lean<Doc>();
      assert.equal(cat?.shop, 'shop-eventos');
      assert.equal((cat?.source as Doc).source, 'app');
      assert.equal(await models.items.countDocuments({ shop: 'app' }), 0);
    });

    await test('a seção Eventos é criada uma vez só (idempotente)', async () => {
      await run();
      await run();
      assert.equal(await models.itemShops.countDocuments(), 1);
      assert.equal(await svc.ensureEventsShop(models.itemShops), false);
      assert.equal(await models.itemShops.countDocuments(), 1);
    });

    await test('carga parcial não toca no evento nem cria a seção', async () => {
      await models.itemShops.deleteMany({});
      const partial = await svc.loadItemSources({
        offline: true,
        shops: ['t17'],
      });
      assert.equal(partial.events.items.length, 0);
      await run(partial);
      assert.equal(await models.itemShops.countDocuments(), 0);
      assert.equal((await find('dado-oogie-boogie'))?.shop, 'shop-eventos');
      // Volta ao estado completo para os testes seguintes.
      await run();
      assert.equal(await models.itemShops.countDocuments(), 1);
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
        shop: 't17',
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

    // ─── Formato novo (fase 1 das colunas): só o t17, a partir da fixture v2 ──
    const v2Dir = path.join(__dirname, 'fixtures', 'items', 'v2');
    const v2 = await svc.loadItemSources({
      fixturesDir: v2Dir,
      shops: ['t17'],
    });
    const offCount = () => models.items.countDocuments({ offShop: true });
    const t17Off = () =>
      models.items.countDocuments({ offShop: true, shop: 't17' });

    await test('carga parcial: só a loja pedida, sem item do app, com escopo', async () => {
      assert.deepEqual(v2.scope, { topics: ['t17'] });
      assert.equal(v2.shops.length, 1);
      assert.equal(v2.items.length, 149);
      assert.equal(v2.categories.length, 15);
      assert.equal(v2.events.items.length, 0);
      await assert.rejects(
        svc.loadItemSources({ fixturesDir: v2Dir, shops: ['t99'] }),
        /Loja desconhecida/
      );
    });

    await test('v2 t17 sobre o banco legado: só o t17 é tocado, dry-run não grava', async () => {
      const before = {
        items: await models.items.countDocuments(),
        off: await offCount(),
        t20: await models.items.countDocuments({ shop: 't20' }),
      };
      const dry = await run(v2, false);
      assert.equal(dry.apply, false);
      assert.deepEqual(dry.blockedShops, []);
      assert.equal(dry.columns.length, 15);
      assert.ok(dry.items.offShop > 0);
      assert.equal(await models.items.countDocuments(), before.items);
      assert.equal(await offCount(), before.off);
      assert.equal(
        await models.categories.countDocuments({ key: 't17:municoes' }),
        0
      );

      const done = await run(v2);
      assert.equal(done.items.offShop, dry.items.offShop);
      // Nada fora do t17 foi marcado; o do app e as outras lojas ficam.
      assert.equal(await offCount(), before.off + done.items.offShop);
      assert.equal(await offCount(), await t17Off());
      assert.equal(
        await models.items.countDocuments({ shop: 't20' }),
        before.t20
      );
      assert.equal(
        await models.items.countDocuments({ shop: 't20', offShop: true }),
        0
      );
      assert.equal((await find('dado-oogie-boogie'))?.offShop, false);
      assert.equal(
        await models.categories.countDocuments({
          topic: { $ne: 't17' },
          offShop: true,
        }),
        0
      );
    });

    await test('categoria nova grava as colunas inferidas; campos tipados e extra do item', async () => {
      const category = await models.categories
        .findOne({ key: 't17:municoes' })
        .lean<Doc>();
      assert.equal(category?.name, 'Munições');
      assert.equal(category?.slug, 'municoes');
      const defs = category?.columnDefs as Doc[];
      assert.deepEqual(
        defs.map((d) => [d.label, d.role, d.type]),
        [
          ['Imagem', 'image', 'text'],
          ['Nome', 'name', 'text'],
          ['Compatibilidade', null, 'text'],
          ['Quantidade', 'packSize', 'number'],
          ['Peso do Pacote', null, 'number'],
          ['Disponibilidade', null, 'select'],
          ['Preço', 'price', 'gil'],
        ]
      );
      const arrows = await find('flechas-convencionais');
      assert.equal(arrows?.packSize, 20);
      assert.deepEqual(arrows?.extra, {
        compatibilidade: 'Arcos',
        quantidade: 20,
        pesoDoPacote: 600,
        disponibilidade: 'Convencional',
      });
      assert.equal(arrows?.kind, 'ammo');
      assert.equal(typeof arrows?.icon, 'string');

      const dagger = await find('adaga-de-ferro');
      assert.deepEqual(dagger?.properties, ['Leve', 'Acuidade', 'Arremesso']);
      assert.equal((dagger?.weapon as Doc).range, '1m | 6/18m');
      assert.equal(dagger?.twoHanded, false);
      assert.deepEqual(dagger?.slots, ['hand']);
      assert.equal(dagger?.tier, 'F');
      assert.equal(dagger?.price, 50);
      assert.equal((dagger?.extra as Doc).categoria, 'Simples');
      assert.ok(String(dagger?.icon).startsWith('http'));

      const twoHanded = await models.items
        .findOne({ shop: 't17', twoHanded: true, offShop: { $ne: true } })
        .lean<Doc>();
      assert.deepEqual(twoHanded?.slots, ['hand', 'offhand']);
      const legs = await models.items
        .findOne({ shop: 't17', slots: ['legs'] })
        .lean<Doc>();
      const feet = await models.items
        .findOne({ shop: 't17', slots: ['feet'] })
        .lean<Doc>();
      assert.ok(legs && feet);
      const versatile = await models.items
        .findOne({ shop: 't17', properties: /^Versátil \(/ })
        .lean<Doc>();
      assert.ok(versatile);
    });

    await test('segunda execução do v2 não muda nada e as colunas ficam como salvas', async () => {
      const again = await run(v2);
      for (const r of [again.categories, again.effects, again.items]) {
        assert.equal(r.created, 0, r.label);
        assert.equal(r.updated, 0, r.label);
        assert.equal(r.offShop, 0, r.label);
      }
      assert.equal(again.changed, false);
      assert.ok(again.columns.every((c) => c.action === 'unchanged'));
    });

    await test('categoria com colunas editadas (curadas) não tem as colunas sobrescritas', async () => {
      const saved = (
        await models.categories.findOne({ key: 't17:espadas' }).lean<Doc>()
      )?.columnDefs as Doc[];
      const edited = saved.map((d) =>
        d.id === 'categoria' ? { ...d, label: 'Classe (staff)' } : d
      );
      await models.categories.updateOne(
        { key: 't17:espadas' },
        { $set: { columnDefs: edited, curatedFields: ['columnDefs'] } }
      );
      const report = await run(v2);
      const entry = report.columns.find((c) => c.key === 't17:espadas');
      assert.equal(entry?.action, 'kept');
      assert.deepEqual(entry?.diff.typeMismatch, []);
      assert.equal(report.categories.updated, 0);
      const after = (
        await models.categories.findOne({ key: 't17:espadas' }).lean<Doc>()
      )?.columnDefs as Doc[];
      assert.equal(
        after.find((d) => d.id === 'categoria')?.label,
        'Classe (staff)'
      );
    });

    await test('categoria existente sem colunas salvas as recebe', async () => {
      await models.categories.updateOne(
        { key: 't17:machados' },
        { $unset: { columnDefs: '' } }
      );
      const dry = await run(v2, false);
      assert.equal(
        dry.columns.find((c) => c.key === 't17:machados')?.action,
        'write'
      );
      assert.equal(dry.categories.updated, 1);
      await run(v2);
      const doc = await models.categories
        .findOne({ key: 't17:machados' })
        .lean<Doc>();
      assert.equal((doc?.columnDefs as Doc[]).length, 10);
      assert.equal((await run(v2)).changed, false);
    });

    await test('impacto nas fichas: item existente cujo espaço muda aparece no relatório', async () => {
      await models.items.updateOne(
        { slug: 'adaga-de-ferro' },
        { $set: { slots: ['accessory1'] } }
      );
      const report = await run(v2);
      const hit = report.sheetImpact.find((i) => i.name === 'Adaga de Ferro');
      assert.deepEqual(hit?.fields, ['slots']);
      assert.deepEqual((await find('adaga-de-ferro'))?.slots, ['hand']);
    });

    await test('loja que lê 0 itens é bloqueada: nada é aplicado nem vira offShop', async () => {
      const empty = structuredClone(v2);
      empty.items = [];
      empty.categories = [];
      empty.shops[0].items = [];
      empty.shops[0].categories = [];
      const before = {
        off: await offCount(),
        items: await models.items.countDocuments(),
      };
      const report = await run(empty);
      assert.equal(report.blockedShops.length, 1);
      assert.equal(report.blockedShops[0].id, 't17');
      assert.equal(report.blockedShops[0].loaded, 0);
      assert.ok(report.blockedShops[0].had > 100);
      assert.equal(report.items.offShop, 0);
      assert.equal(report.categories.offShop, 0);
      assert.equal(await offCount(), before.off);
      assert.equal(await models.items.countDocuments(), before.items);
    });

    await test('loja que perde mais de 50% dos itens é bloqueada; perda menor passa', async () => {
      const cut = structuredClone(v2);
      cut.items = cut.items.slice(0, 40);
      const before = await offCount();
      const blocked = await run(cut);
      assert.equal(blocked.blockedShops.length, 1);
      assert.equal(blocked.blockedShops[0].loaded, 40);
      assert.match(blocked.blockedShops[0].reason, /perdeu/);
      assert.equal(blocked.items.offShop, 0);
      assert.equal(await offCount(), before);

      const mild = structuredClone(v2);
      mild.items = mild.items.slice(0, 140);
      const ok = await run(mild);
      assert.deepEqual(ok.blockedShops, []);
      assert.equal(ok.items.offShop, 9);
      assert.equal(await offCount(), before + 9);
      // Volta ao normal: os 9 voltam à loja.
      const back = await run(v2);
      assert.equal(back.items.restored, 9);
    });

    await test('carga completa antiga continua marcando offShop por loja (escopo = todas)', async () => {
      const full = structuredClone(sources);
      const report = await run(full, false);
      // O t17 legado difere do v2 gravado: o plano mexe só no que o fórum diz.
      assert.deepEqual(report.blockedShops, []);
      assert.ok(Array.isArray(report.columns));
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
