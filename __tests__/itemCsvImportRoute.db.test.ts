/**
 * Rota POST /api/items/import/csv contra o banco REAL, mas só em coleções
 * temporárias (`zz_test_csvroute_*`): item, categoria e USUÁRIO são registrados
 * sobre elas antes de importar a rota, e a sessão é simulada. As coleções de
 * verdade nunca são lidas ou gravadas e o fórum não é acessado (a rota do
 * fórum só é chamada com a trava ocupada, quando responde antes de ler).
 * Roda com `ALLOW_DB_TESTS=1 npm run test:item-csv-import:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import Module from 'node:module';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

type Doc = Record<string, unknown>;

let currentToken: string | null = null;
let FakeUser: Model<Doc>;
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: () => (currentToken ? { value: currentToken } : undefined),
      }),
    };
  }
  if (/db\/users\/users$/.test(request)) {
    return { __esModule: true, default: FakeUser };
  }
  return originalLoad.call(this, request, ...rest);
};

async function main() {
  await connectDB();
  const { default: ItemSchema } = await import('../db/items/schema');
  const { default: EffectSchema } = await import('../db/itemEffects/schema');
  const { default: CategorySchema } =
    await import('../db/itemCategories/schema');
  const { default: UserSchema } = await import('../db/users/schema');

  const conn = mongoose.connection;
  const models = {
    items: conn.model('Item', ItemSchema, 'zz_test_csvroute_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_csvroute_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_csvroute_categories'
    ),
    users: conn.model('ZzCsvRouteUser', UserSchema, 'zz_test_csvroute_users'),
  } as unknown as Record<
    'items' | 'effects' | 'categories' | 'users',
    Model<Doc>
  >;
  FakeUser = models.users;
  for (const m of Object.values(models)) {
    assert.ok(
      m.collection.name.startsWith('zz_test_csvroute_'),
      m.collection.name
    );
  }
  const { signToken } = await import('../services/auth.service');
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_csvroute_items'
  );
  const route = await import('../app/api/items/import/csv/route');
  const bbRoute = await import('../app/api/items/import/bbcode/route');
  const forumRoute = await import('../app/api/items/import/route');
  const { sharedImportCache } = await import('../services/itemImportCache');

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

  const token = (username: string, role: string) =>
    signToken({ username, role, provider: 'local' });
  await models.users.create([
    { username: 'zz_admin', role: 'admin' },
    { username: 'zz_editor', role: 'editor' },
    { username: 'zz_viewer', role: 'viewer' },
  ]);
  const as = {
    anon: null,
    viewer: token('zz_viewer', 'viewer'),
    editor: token('zz_editor', 'editor'),
    admin: token('zz_admin', 'admin'),
  };
  const call = async (
    who: keyof typeof as,
    body: unknown,
    options: { origin?: string | null; raw?: string } = {}
  ) => {
    currentToken = as[who];
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (options.origin !== null) {
      headers.origin = options.origin ?? 'http://localhost';
    }
    const response = await route.POST(
      new Request('http://localhost/api/items/import/csv', {
        method: 'POST',
        headers,
        body: options.raw ?? JSON.stringify(body),
      })
    );
    return { status: response.status, body: (await response.json()) as Doc };
  };
  const callBb = async (body: unknown) => {
    currentToken = as.editor;
    const response = await bbRoute.POST(
      new Request('http://localhost/api/items/import/bbcode', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
        },
        body: JSON.stringify(body),
      })
    );
    return { status: response.status, body: (await response.json()) as Doc };
  };
  const tableOf = (name: string) =>
    `[table][tr][td][b]Nome[/b][/td][td][b]Valor[/b][/td][/tr][tr][td]${name}[/td][td]10 Gil[/td][/tr][/table]`;
  const BB = `[b]Pacote Z[/b]\n${tableOf('Faca Z1')}\n${tableOf('Faca Z2')}`;
  const base = {
    mode: 'many',
    existing: 'update',
    csv: 'Nome;Categoria do app;Preço\nBastão;Cajados;5\n',
    newCategoryShop: 't18',
  };

  try {
    await test('origem inválida 403, anônimo 401, visitante 403', async () => {
      assert.equal((await call('admin', base, { origin: null })).status, 403);
      assert.equal(
        (await call('admin', base, { origin: 'http://evil.example' })).status,
        403
      );
      const anon = await call('anon', base);
      assert.equal(anon.status, 401);
      assert.equal(anon.body.reason, 'unauthenticated');
      const viewer = await call('viewer', base);
      assert.equal(viewer.status, 403);
      assert.equal(await models.items.countDocuments({}), 0);
    });

    await test('corpo inválido 400; acima do limite 413 (arquivo e corpo)', async () => {
      const invalid = await call('editor', null, { raw: '{nope' });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.reason, 'bad-input');
      assert.equal((await call('editor', null, { raw: '[]' })).status, 400);
      // Corpo gigante: recusado antes de virar JSON.
      const huge = await call('editor', null, {
        raw: `{"csv":"${'x'.repeat(3 * 1024 * 1024)}"}`,
      });
      assert.equal(huge.status, 413);
      // Arquivo de mais de 1 MB dentro do limite do corpo: recusado pelo serviço.
      const big = await call('editor', {
        ...base,
        csv: 'Nome;Categoria do app\n' + 'a;b\n'.repeat(300000),
      });
      assert.equal(big.status, 413);
      assert.equal(big.body.reason, 'too-large');
    });

    await test('erros tipados chegam como { error, reason }', async () => {
      const noCol = await call('editor', {
        ...base,
        csv: 'Nome;Preço\nA;1\n',
      });
      assert.equal(noCol.status, 400);
      assert.equal(noCol.body.reason, 'no-category-column');
      assert.deepEqual(noCol.body.headers, ['Nome', 'Preço']);
      assert.equal(typeof noCol.body.error, 'string');
      const noMode = await call('editor', { csv: 'a', existing: 'update' });
      assert.equal(noMode.status, 400);
      assert.equal(noMode.body.reason, 'bad-input');
    });

    let previewId = '';
    await test('prévia (editor) com csvBase64 em windows-1252; não grava', async () => {
      const bytes = Buffer.from(
        'Nome;Categoria do app;Preço\nBastão;Cajados;5\n',
        'latin1'
      );
      const res = await call('editor', {
        mode: 'many',
        existing: 'update',
        newCategoryShop: 't18',
        csvBase64: bytes.toString('base64'),
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.applied, false);
      previewId = String(res.body.previewId);
      const report = res.body.report as {
        categories: { name: string; isNew: boolean }[];
        totals: { created: number };
      };
      assert.equal(report.categories[0].name, 'Cajados');
      assert.equal(report.totals.created, 1);
      assert.equal(await models.items.countDocuments({}), 0);
    });

    await test('aplicar com o previewId grava; outra pessoa não aplica a prévia alheia', async () => {
      const other = await call('admin', { apply: true, previewId });
      assert.equal(other.status, 409);
      assert.equal(other.body.reason, 'preview-expired');
      const res = await call('editor', { apply: true, previewId });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.applied, true);
      const item = (await models.items
        .findOne({ slug: 'bastao' })
        .lean()) as Doc;
      assert.ok(item);
      assert.equal(item.price, 5);
      assert.equal((item.source as Doc).topic, 'csv');
      assert.equal(item.shop, 't18');
      const cat = (await models.categories
        .findOne({ key: 'app:cajados' })
        .lean()) as Doc;
      assert.equal(cat.shop, 't18');
      assert.equal(await models.categories.countDocuments({}), 1);
    });

    await test('trava compartilhada: com import em andamento, CSV e fórum recebem 409', async () => {
      const cache = sharedImportCache();
      cache.running = true;
      try {
        const csvBusy = await call('editor', base);
        assert.equal(csvBusy.status, 409);
        assert.equal(csvBusy.body.reason, 'busy');
        // A rota do fórum responde antes de ler o fórum.
        currentToken = as.editor;
        const forum = await forumRoute.POST(
          new Request('http://localhost/api/items/import', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: 'http://localhost',
            },
            body: '{}',
          })
        );
        assert.equal(forum.status, 409);
      } finally {
        cache.running = false;
      }
    });

    await test('CSV: categoria nova sem seção, com app ou inexistente recebe 400', async () => {
      const fresh = {
        ...base,
        csv: 'Nome;Categoria do app;Preço\nAnel;Joias Novas;5\n',
      };
      const { newCategoryShop: _omit, ...noShop } = fresh;
      void _omit;
      for (const body of [
        noShop,
        { ...fresh, newCategoryShop: 'app' },
        { ...fresh, newCategoryShop: 'zz-nao-existe' },
      ]) {
        const res = await call('editor', body);
        assert.equal(res.status, 400);
        assert.equal(res.body.reason, 'shop-required');
        assert.equal(res.body.error, 'Escolha a seção da categoria nova.');
      }
    });

    await test('BBCode (juntar): categoria nova em t18 grava shop e a prévia mostra a seção', async () => {
      const preview = await callBb({
        bbcode: BB,
        tableMode: 'merge',
        tableIndices: [0, 1],
        existing: 'update',
        categoryName: 'Facas Z',
        shop: 't18',
        apply: false,
      });
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      const report = preview.body.report as {
        categories: { shop: string; isNew: boolean }[];
      };
      assert.equal(report.categories[0].shop, 't18');
      const applied = await callBb({
        apply: true,
        previewId: preview.body.previewId,
      });
      assert.equal(applied.status, 200, JSON.stringify(applied.body));
      const cat = (await models.categories
        .findOne({ key: 'app:facas-z' })
        .lean()) as Doc;
      assert.equal(cat.shop, 't18');
      assert.equal(cat.topic, 'app');
      const item = (await models.items
        .findOne({ slug: 'faca-z1' })
        .lean()) as Doc;
      assert.equal(item.shop, 't18');
    });

    await test('BBCode (juntar): sem seção, com app ou inexistente recebe 400', async () => {
      const req = {
        bbcode: BB,
        tableMode: 'merge',
        tableIndices: [0],
        existing: 'update',
        categoryName: 'Sem Secao',
        apply: false,
      };
      for (const extra of [
        {},
        { shop: '' },
        { shop: 'app' },
        { shop: 'zz-nao-existe' },
      ]) {
        const res = await callBb({ ...req, ...extra });
        assert.equal(res.status, 400, JSON.stringify(extra));
        assert.equal(res.body.reason, 'shop-required');
        assert.equal(res.body.error, 'Escolha a seção da categoria nova.');
      }
      assert.equal(
        await models.categories.countDocuments({ name: 'Sem Secao' }),
        0
      );
    });

    await test('BBCode (separar): cada tabela nova vai para a sua seção; app recusa', async () => {
      const split = (shops: (string | undefined)[]) =>
        callBb({
          bbcode: BB,
          tableMode: 'split',
          existing: 'update',
          apply: false,
          targets: shops.map((shop, i) => ({
            tableIndex: i,
            categoryName: `Divisão ${i + 1}`,
            ...(shop ? { shop } : {}),
          })),
        });
      for (const bad of [
        ['t17', 'app'],
        ['t17', undefined],
        ['t17', 'zz'],
      ]) {
        const res = await split(bad);
        assert.equal(res.status, 400, JSON.stringify(bad));
        assert.equal(res.body.reason, 'shop-required');
      }
      const preview = await split(['t17', 't20']);
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      const applied = await callBb({
        apply: true,
        previewId: preview.body.previewId,
      });
      assert.equal(applied.status, 200, JSON.stringify(applied.body));
      const one = (await models.categories
        .findOne({ key: 'app:divisao-1' })
        .lean()) as Doc;
      const two = (await models.categories
        .findOne({ key: 'app:divisao-2' })
        .lean()) as Doc;
      assert.equal(one.shop, 't17');
      assert.equal(two.shop, 't20');
    });
  } finally {
    await wipe();
    patchable._load = originalLoad;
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
