/**
 * `runImport` (prévia, apply, plan-changed, preview-expired) contra coleções
 * temporárias `zz_test_run_*`; as de verdade nunca são lidas nem gravadas. Lê
 * as fixtures do formato novo. Roda com `ALLOW_DB_TESTS=1`.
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

  const conn = mongoose.connection;
  const models = {
    items: conn.model('ZzRunItem', ItemSchema, 'zz_test_run_items'),
    effects: conn.model('ZzRunEffect', EffectSchema, 'zz_test_run_effects'),
    categories: conn.model(
      'ZzRunCategory',
      CategorySchema,
      'zz_test_run_categories'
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
    let asked: string[][] = [];
    const load = (shops: string[]) => {
      asked.push(shops);
      // As fixtures v2 só têm t17 e t18: o teste lê sempre t17.
      return svc.loadItemSources({ shops: ['t17'], fixturesDir: V2 });
    };
    // Nenhuma loja está pausada hoje; o teste pausa a t18 para exercitar a trava.
    const defs = svc.SHOPS.map((s) =>
      s.id === 't18' ? { ...s, paused: 'em obras' } : s
    );
    const go = (
      cache: ReturnType<typeof run.createImportCache>,
      body: Doc,
      now?: () => number,
      userId = 'zz-user-a'
    ) => run.runImport({ body, load, cache, models, now, userId, defs });

    await test('loja padrão exclui a pausada (t18)', async () => {
      const cache = run.createImportCache();
      asked = [];
      const res = await go(cache, {});
      assert.equal(res.status, 200);
      assert.deepEqual(asked[0], ['t17', 't20', 't24', 't53']);
    });

    await test('t18 explícito e loja desconhecida dão 400', async () => {
      const cache = run.createImportCache();
      const paused = await go(cache, { shops: ['t18'] });
      assert.equal(paused.status, 400);
      assert.match(String(paused.body.error), /pausada/);
      const unknown = await go(cache, { shops: ['t999'] });
      assert.equal(unknown.status, 400);
      const empty = await go(cache, { shops: [] });
      assert.equal(empty.status, 400);
      assert.equal(cache.running, false);
    });

    await test('loadItemSources recusa pausada, salvo allowPaused', async () => {
      await assert.rejects(
        svc.loadItemSources({ shops: ['t18'], fixturesDir: V2, defs }),
        /pausada/
      );
      const ok = await svc.loadItemSources({
        shops: ['t18'],
        fixturesDir: V2,
        defs,
        allowPaused: true,
      });
      assert.ok(ok.items.length > 0);
    });

    await test('prévia não grava e traz report.shops', async () => {
      const cache = run.createImportCache();
      const res = await go(cache, { shops: ['t17'] });
      assert.equal(res.status, 200);
      assert.equal(res.body.applied, false);
      assert.ok(typeof res.body.previewId === 'string');
      const report = res.body.report as {
        shops: { id: string; format: string; loaded: number; had: number }[];
      };
      assert.equal(report.shops[0].id, 't17');
      assert.equal(report.shops[0].format, 'v2');
      assert.ok(report.shops[0].loaded > 0);
      assert.equal(report.shops[0].had, 0);
      assert.equal(await models.items.countDocuments(), 0);
    });

    await test('apply grava, repete como preview-expired e relê com 0 alterações', async () => {
      const cache = run.createImportCache();
      const preview = await go(cache, { shops: ['t17'] });
      const body = { apply: true, previewId: preview.body.previewId };
      const applied = await go(cache, body);
      assert.equal(applied.status, 200);
      assert.equal(applied.body.applied, true);
      assert.ok((await models.items.countDocuments()) > 0);
      const again = await go(cache, body);
      assert.equal(again.status, 409);
      assert.equal(again.body.code, 'preview-expired');
      const reread = await go(cache, { shops: ['t17'] });
      const report = reread.body.report as { changed: boolean };
      assert.equal(report.changed, false);
    });

    await test('banco alterado entre prévia e apply dá plan-changed sem gravar', async () => {
      await wipe();
      const cache = run.createImportCache();
      const preview = await go(cache, { shops: ['t17'] });
      // Outra pessoa importa antes: o plano "criar tudo" deixa de valer.
      const other = await svc.loadItemSources({
        shops: ['t17'],
        fixturesDir: V2,
      });
      await svc.importItems(other, { apply: true, models });
      const before = await models.items.countDocuments();
      const res = await go(cache, {
        apply: true,
        previewId: preview.body.previewId,
      });
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'plan-changed');
      assert.equal(res.body.applied, false);
      assert.ok(typeof res.body.previewId === 'string');
      assert.ok(res.body.report);
      assert.equal(await models.items.countDocuments(), before);
      // A prévia nova (0 alterações) aplica sem surpresa.
      const retry = await go(cache, {
        apply: true,
        previewId: res.body.previewId,
      });
      assert.equal(retry.status, 200);
    });

    await test('apply com banco alterado DENTRO da janela (entre o plano e a leitura) dá plan-changed sem gravar', async () => {
      await wipe();
      const cache = run.createImportCache();
      const preview = await go(cache, { shops: ['t17'] });
      const other = await svc.loadItemSources({
        shops: ['t17'],
        fixturesDir: V2,
      });
      // A edição entra durante o próprio apply, logo antes de ele ler as
      // categorias: o apply precisa notar, não gravar o plano velho.
      let injected = false;
      const original = models.categories;
      const spied = new Proxy(original, {
        get(target, prop, receiver) {
          if (prop === 'find' && !injected) {
            injected = true;
            return (...args: unknown[]) => {
              // Gravação síncrona do ponto de vista do teste: dispara e deixa
              // o find esperar por ela via then encadeado.
              const write = svc.importItems(other, {
                apply: true,
                models: { ...models, categories: original },
              });
              const query = (target.find as (...a: unknown[]) => unknown)(
                ...args
              ) as { select: (s: string) => { lean: () => Promise<unknown> } };
              return {
                select: (sel: string) => ({
                  lean: async () => {
                    await write;
                    return query.select(sel).lean();
                  },
                }),
              };
            };
          }
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const res = await run.runImport({
        body: { apply: true, previewId: preview.body.previewId },
        load,
        cache,
        models: { ...models, categories: spied } as typeof models,
        userId: 'zz-user-a',
      });
      assert.equal(injected, true);
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'plan-changed');
      assert.equal(res.body.applied, false);
      // Só a gravação "de outra pessoa" existe: o apply abortado nada gravou.
      const afterOther = await models.items.countDocuments();
      const report = res.body.report as { changed: boolean };
      assert.equal(report.changed, false);
      assert.ok(afterOther > 0);
    });

    await test('prévia de outro usuário é recusada e continua valendo para o dono', async () => {
      await wipe();
      const cache = run.createImportCache();
      const preview = await go(cache, { shops: ['t17'] });
      const body = { apply: true, previewId: preview.body.previewId };
      const stranger = await go(cache, body, undefined, 'zz-user-b');
      assert.equal(stranger.status, 409);
      assert.equal(stranger.body.code, 'preview-expired');
      assert.equal(await models.items.countDocuments(), 0);
      const owner = await go(cache, body);
      assert.equal(owner.status, 200);
      assert.equal(owner.body.applied, true);
    });

    await test('prévia expira pelo TTL e o cache tem limite', async () => {
      const cache = run.createImportCache();
      let clock = 1_000_000;
      const preview = await go(cache, { shops: ['t17'] }, () => clock);
      clock += run.PREVIEW_TTL_MS;
      const res = await go(
        cache,
        { apply: true, previewId: preview.body.previewId },
        () => clock
      );
      assert.equal(res.body.code, 'preview-expired');
      for (let i = 0; i < run.MAX_PREVIEWS + 3; i += 1) {
        await go(cache, { shops: ['t17'] }, () => clock);
      }
      assert.ok(cache.previews.size <= run.MAX_PREVIEWS);
    });

    await test('trava: segundo import simultâneo dá 409', async () => {
      const cache = run.createImportCache();
      cache.running = true;
      const res = await go(cache, { shops: ['t17'] });
      assert.equal(res.status, 409);
      assert.equal(cache.running, true);
    });

    console.log(`\n${passed} testes ok`);
  } finally {
    await wipe();
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
