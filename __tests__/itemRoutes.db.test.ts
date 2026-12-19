/**
 * Rotas de itens, efeitos e categorias contra o banco REAL, mas só em coleções
 * temporárias (`zz_test_routes_*`): os modelos de item, efeito, categoria e
 * USUÁRIO são registrados sobre elas antes de importar as rotas, e a sessão é
 * simulada (cookie falso, usuários criados na coleção temporária). Nada das
 * coleções de verdade é lido ou gravado, e o fórum nunca é acessado.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:items:db`; sem a variável, recusa.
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

// A sessão vem do cookie `session`; `next/headers` não existe fora de uma
// requisição, então o teste o substitui e escolhe o token de cada chamada.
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
    items: conn.model('Item', ItemSchema, 'zz_test_routes_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_routes_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_routes_categories'
    ),
    users: conn.model('ZzTestUser', UserSchema, 'zz_test_routes_users'),
  } as unknown as Record<
    'items' | 'effects' | 'categories' | 'users',
    Model<Doc>
  >;
  FakeUser = models.users;
  for (const m of Object.values(models)) {
    assert.ok(
      m.collection.name.startsWith('zz_test_routes_'),
      m.collection.name
    );
  }

  const { signToken } = await import('../services/auth.service');
  const importer = await import('../services/itemImport.service');
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_routes_items'
  );

  const itemsRoute = await import('../app/api/items/route');
  const itemRoute = await import('../app/api/items/[slug]/route');
  const itemRelease = await import('../app/api/items/[slug]/release/route');
  const importRoute = await import('../app/api/items/import/route');
  const effectsRoute = await import('../app/api/item-effects/route');
  const effectRoute = await import('../app/api/item-effects/[key]/route');
  const categoryRoute = await import('../app/api/item-categories/[key]/route');
  const categoryRelease =
    await import('../app/api/item-categories/[key]/release/route');

  const wipe = async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void wipe().finally(() => process.exit(1)));
  }
  await wipe();
  for (const model of Object.values(models)) await model.init();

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
    handler: (req: Request, ctx: never) => Promise<Response>,
    who: keyof typeof as,
    options: { body?: unknown; params?: Record<string, string> } = {}
  ) => {
    currentToken = as[who];
    const request = new Request('http://localhost/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const response = await handler(request, {
      params: Promise.resolve(options.params ?? {}),
    } as never);
    return { status: response.status, body: (await response.json()) as Doc };
  };
  const find = (slug: string) => models.items.findOne({ slug }).lean<Doc>();
  const sources = await importer.loadItemSources({
    offline: true,
    allowPaused: true,
  });
  const reimport = (src = sources) =>
    importer.importItems(src, { apply: true });

  try {
    await reimport();

    await test('visitante e anônimo recebem 403 em toda escrita', async () => {
      const writes: [string, () => Promise<{ status: number }>][] = [];
      for (const who of ['anon', 'viewer'] as const) {
        writes.push(
          [
            `POST item (${who})`,
            () => call(itemsRoute.POST, who, { body: { name: 'X' } }),
          ],
          [
            `PUT item (${who})`,
            () =>
              call(itemRoute.PUT, who, {
                body: { price: 1 },
                params: { slug: 'longbow' },
              }),
          ],
          [
            `DELETE item (${who})`,
            () => call(itemRoute.DELETE, who, { params: { slug: 'longbow' } }),
          ],
          [
            `release item (${who})`,
            () =>
              call(itemRelease.POST, who, {
                body: { field: 'price' },
                params: { slug: 'longbow' },
              }),
          ],
          [
            `POST efeito (${who})`,
            () => call(effectsRoute.POST, who, { body: { name: 'X' } }),
          ],
          [
            `PUT efeito (${who})`,
            () =>
              call(effectRoute.PUT, who, {
                body: { description: 'x' },
                params: { key: 'efeitosRanged.perseguidora' },
              }),
          ],
          [
            `DELETE efeito (${who})`,
            () =>
              call(effectRoute.DELETE, who, {
                params: { key: 'efeitosRanged.perseguidora' },
              }),
          ],
          [
            `PUT categoria (${who})`,
            () =>
              call(categoryRoute.PUT, who, {
                body: { name: 'X' },
                params: { key: 't17:arcos' },
              }),
          ],
          [
            `release categoria (${who})`,
            () =>
              call(categoryRelease.POST, who, {
                body: { field: 'name' },
                params: { key: 't17:arcos' },
              }),
          ],
          [
            `POST importar (${who})`,
            () => call(importRoute.POST, who, { body: { apply: false } }),
          ]
        );
      }
      for (const [label, run] of writes) {
        assert.equal((await run()).status, 403, label);
      }
      // Nada foi gravado.
      assert.deepEqual((await find('longbow'))?.curatedFields, []);
    });

    await test('GET lojas da importação: só staff, com contagem', async () => {
      for (const who of ['anon', 'viewer'] as const) {
        assert.equal((await call(importRoute.GET as never, who)).status, 403);
      }
      for (const who of ['editor', 'admin'] as const) {
        const res = await call(importRoute.GET as never, who);
        assert.equal(res.status, 200, who);
        const shops = res.body.shops as Doc[];
        assert.deepEqual(
          shops.map((s) => s.id),
          ['t17', 't18', 't20', 't24', 't53']
        );
        assert.equal(
          shops.find((s) => s.id === 't18')?.paused !== undefined,
          true
        );
        assert.equal(shops.find((s) => s.id === 't17')?.format, 'v2');
        assert.equal(typeof shops[0].count, 'number');
      }
    });

    await test('leitura é aberta e redigida por papel', async () => {
      const visitor = await call(itemsRoute.GET as never, 'anon');
      assert.equal(visitor.status, 200);
      const items = visitor.body.items as Doc[];
      assert.ok(items.length > 300);
      const raw = JSON.stringify(visitor.body);
      for (const secret of [
        'curatedFields',
        'warnings',
        '"flags"',
        'sourceTopic',
      ]) {
        assert.equal(raw.includes(secret), false, secret);
      }
      // Itens fora da loja não aparecem.
      const staff = await call(itemsRoute.GET as never, 'editor');
      assert.ok(Array.isArray((staff.body.items as Doc[])[0].curatedFields));
      assert.ok((staff.body.categories as Doc[]).length >= 30);
    });

    await test('editar pela rota cura o campo e a reimportação o respeita', async () => {
      const edit = await call(itemRoute.PUT, 'editor', {
        body: { price: 999 },
        params: { slug: 'longbow' },
      });
      assert.equal(edit.status, 200);
      assert.deepEqual((await find('longbow'))?.curatedFields, ['price']);
      const changed = structuredClone(sources);
      for (const item of changed.items)
        if (item.slug === 'longbow') item.price = 150;
      await reimport(changed);
      assert.equal((await find('longbow'))?.price, 999);
      const staff = await call(itemsRoute.GET as never, 'admin');
      const longbow = (staff.body.items as Doc[]).find(
        (i) => i.slug === 'longbow'
      );
      assert.deepEqual(longbow?.curatedFields, ['price']);
      await reimport();
    });

    await test('devolver ao fórum pela rota volta a atualizar', async () => {
      const released = await call(itemRelease.POST, 'editor', {
        body: { field: 'price' },
        params: { slug: 'longbow' },
      });
      assert.equal(released.status, 200);
      assert.deepEqual((await find('longbow'))?.curatedFields, []);
      await reimport();
      assert.equal((await find('longbow'))?.price, 150);
      const bad = await call(itemRelease.POST, 'editor', {
        body: {},
        params: { slug: 'longbow' },
      });
      assert.equal(bad.status, 400);
      const gone = await call(itemRelease.POST, 'editor', {
        body: { field: 'price' },
        params: { slug: 'nao-existe' },
      });
      assert.equal(gone.status, 404);
    });

    await test('salvar sem tocar em nada não cura campo nenhum', async () => {
      const longbow = (await find('longbow')) as Doc;
      const weapon = longbow.weapon as { damage: { raw: string } };
      const res = await call(itemRoute.PUT, 'editor', {
        body: {
          name: longbow.name,
          price: longbow.price,
          availability: longbow.availability,
          tier: longbow.tier,
          slots: longbow.slots,
          effects: longbow.effects,
          extra: longbow.extra,
          damageRaw: weapon.damage.raw.replace('dex', 'DES'),
        },
        params: { slug: 'longbow' },
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual((await find('longbow'))?.curatedFields, []);
    });

    await test('editar só o preço de item com ref não resolvido salva', async () => {
      const unresolved = {
        type: 'ref',
        scope: 'efeitosRanged',
        forumKey: 'efeitosRanged.semPar',
        name: 'Sem par',
      };
      await models.items.updateOne(
        { slug: 'longbow' },
        { $set: { effects: [unresolved] } }
      );
      const res = await call(itemRoute.PUT, 'editor', {
        body: { price: 777, effects: [unresolved] },
        params: { slug: 'longbow' },
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const doc = await find('longbow');
      assert.equal(doc?.price, 777);
      assert.deepEqual(doc?.effects, [unresolved]);
      assert.deepEqual(doc?.curatedFields, ['price']);
      // Uma linha nova sem efeito do catálogo continua sendo recusada.
      const bad = await call(itemRoute.PUT, 'editor', {
        body: { effects: [unresolved, { type: 'ref', name: 'Outro' }] },
        params: { slug: 'longbow' },
      });
      assert.equal(bad.status, 400);
      await call(itemRelease.POST, 'editor', {
        body: { field: 'price' },
        params: { slug: 'longbow' },
      });
      await models.items.updateOne(
        { slug: 'longbow' },
        { $set: { curatedFields: [] } }
      );
      await reimport();
    });

    await test('dano e CA em texto são lidos; texto inválido dá 400', async () => {
      const ok = await call(itemRoute.PUT, 'editor', {
        body: { damageRaw: 'd12 + DES + 7' },
        params: { slug: 'longbow' },
      });
      assert.equal(ok.status, 200);
      const doc = await find('longbow');
      assert.deepEqual(
        (doc?.weapon as { damage: { bonus: number; abilities: string[] } })
          .damage.abilities,
        ['dex']
      );
      assert.equal(
        (doc?.weapon as { damage: { bonus: number } }).damage.bonus,
        7
      );
      assert.deepEqual(doc?.curatedFields, ['weapon']);
      const bad = await call(itemRoute.PUT, 'editor', {
        body: { damageRaw: 'muito dano' },
        params: { slug: 'longbow' },
      });
      assert.equal(bad.status, 400);
      await call(itemRelease.POST, 'editor', {
        body: { field: 'weapon' },
        params: { slug: 'longbow' },
      });
      await reimport();
    });

    await test('trocar a categoria mantém o vínculo com o fórum e protege a categoria', async () => {
      const target = await models.categories
        .findOne({ key: 't17:facas' })
        .lean<Doc>();
      assert.ok(target);
      const res = await call(itemRoute.PUT, 'editor', {
        body: { categoryId: String(target._id) },
        params: { slug: 'longbow' },
      });
      assert.equal(res.status, 200);
      const doc = await find('longbow');
      assert.equal((doc?.source as { source: string }).source, 'forum');
      assert.equal(doc?.categoryKey, 't17:facas');
      assert.deepEqual([...(doc?.curatedFields as string[])].sort(), [
        'categoryId',
        'categoryKey',
        'categoryName',
      ]);
      await reimport();
      assert.equal((await find('longbow'))?.categoryKey, 't17:facas');
      // Devolver "categoryId" solta os três juntos.
      await call(itemRelease.POST, 'editor', {
        body: { field: 'categoryId' },
        params: { slug: 'longbow' },
      });
      assert.deepEqual((await find('longbow'))?.curatedFields, []);
      await reimport();
      assert.equal((await find('longbow'))?.categoryKey, 't17:arcos');
      const missing = await call(itemRoute.PUT, 'editor', {
        body: { categoryId: String(new mongoose.Types.ObjectId()) },
        params: { slug: 'longbow' },
      });
      assert.equal(missing.status, 400);
    });

    await test('item novo do app: categoria dá os padrões, efeito nomeado é resolvido', async () => {
      const cat = await models.categories
        .findOne({ key: 't17:arcos' })
        .lean<Doc>();
      const res = await call(itemsRoute.POST, 'admin', {
        body: {
          name: 'Arco do Teste',
          kind: 'weapon',
          categoryId: String(cat?._id),
          price: 100,
          damageRaw: 'd10 + DES',
          effects: [
            { type: 'ref', effectId: 'efeitosRanged.perseguidora' },
            { type: 'condition', condition: 'sleep', save: 'wis', saveDc: 12 },
          ],
        },
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const doc = await find(res.body.slug as string);
      assert.equal((doc?.source as { source: string }).source, 'app');
      assert.deepEqual(doc?.slots, cat?.defaultSlots);
      assert.equal(
        (doc?.effects as { name: string }[])[0].name,
        'Perseguidora'
      );
      const noName = await call(itemsRoute.POST, 'admin', {
        body: { categoryId: String(cat?._id), kind: 'weapon' },
      });
      assert.equal(noName.status, 400);
      const badRef = await call(itemsRoute.POST, 'admin', {
        body: {
          name: 'Z',
          kind: 'gear',
          categoryId: String(cat?._id),
          effects: [{ type: 'ref', effectId: 'efeitosRanged.inexistente' }],
        },
      });
      assert.equal(badRef.status, 400);
      const noDc = await call(itemRoute.PUT, 'admin', {
        body: {
          effects: [{ type: 'condition', condition: 'sleep', save: 'wis' }],
        },
        params: { slug: res.body.slug as string },
      });
      assert.equal(noDc.status, 400);
    });

    await test('excluir: item do app some; do fórum sai da loja e fica fora', async () => {
      const del = await call(itemRoute.DELETE, 'editor', {
        params: { slug: 'arco-do-teste' },
      });
      assert.equal(del.status, 200);
      assert.equal(del.body.result, 'deleted');
      assert.equal(await find('arco-do-teste'), null);

      const hidden = await call(itemRoute.DELETE, 'editor', {
        params: { slug: 'silver-bow' },
      });
      assert.equal(hidden.body.result, 'hidden');
      const doc = await find('silver-bow');
      assert.equal(doc?.offShop, true);
      assert.deepEqual(doc?.curatedFields, ['offShop']);
      await reimport();
      assert.equal((await find('silver-bow'))?.offShop, true);
      const catalog = await call(itemsRoute.GET as never, 'anon');
      assert.equal(
        (catalog.body.items as Doc[]).some((i) => i.slug === 'silver-bow'),
        false
      );
      assert.equal(
        (
          await call(itemRoute.DELETE, 'editor', {
            params: { slug: 'nao-existe' },
          })
        ).status,
        404
      );
    });

    await test('efeito em uso não pode ser excluído e a mensagem traz a contagem', async () => {
      const used = await models.items.countDocuments({
        'effects.effectId': 'efeitosRanged.perseguidora',
      });
      assert.ok(used >= 1);
      const res = await call(effectRoute.DELETE, 'editor', {
        params: { key: 'efeitosRanged.perseguidora' },
      });
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'effect-in-use');
      assert.match(
        String(res.body.error),
        new RegExp(`usado por ${used} (item|itens)`)
      );
      assert.ok(
        await models.effects.findOne({ key: 'efeitosRanged.perseguidora' })
      );
    });

    await test('mesmo nome em seções diferentes são dois efeitos; duplicado no escopo é 409', async () => {
      const keys = (
        await models.effects.find({ name: 'Radiante' }).lean<Doc[]>()
      ).map((e) => e.key);
      assert.ok(keys.length >= 2, `esperava 2 Radiante, veio ${keys}`);
      assert.notEqual(keys[0], keys[1]);
      const a = await call(effectsRoute.POST, 'editor', {
        body: {
          name: 'Brilho Teste',
          scope: 'efeitosMelee',
          description: 'Texto A.',
        },
      });
      assert.equal(a.status, 200);
      assert.equal(a.body.key, 'efeitosMelee.brilhoTeste');
      const b = await call(effectsRoute.POST, 'editor', {
        body: {
          name: 'Brilho Teste',
          scope: 'efeitosEscudos',
          description: 'Texto B.',
        },
      });
      assert.equal(b.body.key, 'efeitosEscudos.brilhoTeste');
      const dup = await call(effectsRoute.POST, 'editor', {
        body: {
          name: 'Brilho Teste',
          scope: 'efeitosMelee',
          description: 'C.',
        },
      });
      assert.equal(dup.status, 409);
      // Efeito sem uso do app: exclui de vez.
      const del = await call(effectRoute.DELETE, 'editor', {
        params: { key: 'efeitosMelee.brilhoTeste' },
      });
      assert.equal(del.status, 200);
      assert.equal(
        await models.effects.findOne({ key: 'efeitosMelee.brilhoTeste' }),
        null
      );
      assert.ok(
        await models.effects.findOne({ key: 'efeitosEscudos.brilhoTeste' })
      );
    });

    await test('editar efeito do fórum cura o texto; o escopo não muda', async () => {
      const res = await call(effectRoute.PUT, 'editor', {
        body: { description: 'Texto da staff.', scope: 'efeitosGerais' },
        params: { key: 'efeitosMelee.avanco' },
      });
      assert.equal(res.status, 200);
      const doc = await models.effects
        .findOne({ key: 'efeitosMelee.avanco' })
        .lean<Doc>();
      assert.equal(doc?.description, 'Texto da staff.');
      assert.equal(doc?.scope, 'efeitosMelee');
      assert.deepEqual(doc?.curatedFields, ['description']);
      await reimport();
      assert.equal(
        (
          await models.effects
            .findOne({ key: 'efeitosMelee.avanco' })
            .lean<Doc>()
        )?.description,
        'Texto da staff.'
      );
    });

    await test('coluna extra com dados pede confirmação; sem dados passa direto', async () => {
      const key = 't17:arcos';
      const before = (await models.categories.findOne({ key }).lean<Doc>())
        ?.columns as string[];
      assert.ok(before.includes('Alcance extra'));
      const withData = await models.items.countDocuments({
        categoryKey: key,
        'extra.alcanceExtra': { $exists: true, $ne: '' },
      });
      assert.ok(withData > 0);

      const without = before.filter((c) => c !== 'Alcance extra');
      const refused = await call(categoryRoute.PUT, 'editor', {
        body: { columns: without },
        params: { key },
      });
      assert.equal(refused.status, 409);
      assert.equal(refused.body.code, 'column-data');
      const impact = (
        refused.body.details as { impact: { items: number; label: string }[] }
      ).impact;
      assert.equal(impact[0].items, withData);
      assert.match(
        String(refused.body.error),
        new RegExp(`${withData} itens perdem`)
      );
      // Recusado: nada mudou.
      assert.equal(
        await models.items.countDocuments({
          categoryKey: key,
          'extra.alcanceExtra': { $exists: true },
        }),
        withData
      );

      // Renomear também perde o valor e também pede confirmação.
      const renamed = before.map((c) =>
        c === 'Alcance extra' ? 'Alcance+' : c
      );
      const renameRefused = await call(categoryRoute.PUT, 'editor', {
        body: { columns: renamed },
        params: { key },
      });
      assert.equal(renameRefused.status, 409);

      // Item do fórum da categoria sem valor na coluna: não ganha proteção.
      const bare = await models.items
        .findOne({
          categoryKey: key,
          'source.source': 'forum',
          'extra.alcanceExtra': { $exists: false },
        })
        .lean<Doc>();
      assert.ok(bare, 'precisa de um item sem a coluna');
      const holder = await models.items
        .findOne({
          categoryKey: key,
          'source.source': 'forum',
          'extra.alcanceExtra': { $exists: true, $ne: '' },
        })
        .lean<Doc>();
      assert.ok(holder, 'precisa de um item com a coluna');
      assert.equal((bare.curatedFields as string[]).includes('extra'), false);

      const confirmed = await call(categoryRoute.PUT, 'editor', {
        body: { columns: without, confirmColumns: true },
        params: { key },
      });
      assert.equal(confirmed.status, 200);
      assert.equal(
        await models.items.countDocuments({
          categoryKey: key,
          'extra.alcanceExtra': { $exists: true },
        }),
        0
      );
      const forumItem = await models.items
        .findOne({ _id: holder._id })
        .lean<Doc>();
      assert.ok((forumItem?.curatedFields as string[]).includes('extra'));
      const bareAfter = await models.items
        .findOne({ _id: bare._id })
        .lean<Doc>();
      assert.equal(
        (bareAfter?.curatedFields as string[]).includes('extra'),
        false
      );
      const cat = await models.categories.findOne({ key }).lean<Doc>();
      assert.deepEqual(cat?.curatedFields, ['columns']);

      // Coluna fixa ou vazia sai sem confirmar.
      const free = await call(categoryRoute.PUT, 'editor', {
        body: { columns: without.filter((c) => c !== 'Habilidade') },
        params: { key },
      });
      assert.equal(free.status, 200);
    });

    await test('categoria: slots padrão valem só para itens novos', async () => {
      const key = 't17:facas';
      const longSlots = (await find('dirk'))?.slots;
      const res = await call(categoryRoute.PUT, 'editor', {
        body: { defaultSlots: ['hand', 'offhand'], twoHanded: true },
        params: { key },
      });
      assert.equal(res.status, 200);
      assert.deepEqual((await find('dirk'))?.slots, longSlots);
      const cat = await models.categories.findOne({ key }).lean<Doc>();
      assert.deepEqual(cat?.defaultSlots, ['hand', 'offhand']);
      assert.deepEqual([...(cat?.curatedFields as string[])].sort(), [
        'defaultSlots',
        'twoHanded',
      ]);
      const rel = await call(categoryRelease.POST, 'editor', {
        body: { field: 'defaultSlots' },
        params: { key },
      });
      assert.equal(rel.status, 200);
      assert.deepEqual(
        (await models.categories.findOne({ key }).lean<Doc>())?.curatedFields,
        ['twoHanded']
      );
    });

    await test('o relatório da prévia lista o que acontece com cada registro', async () => {
      await reimport();
      const preview = structuredClone(sources);
      for (const item of preview.items) {
        if (item.slug === 'dirk') item.price = 1234;
        if (item.slug === 'longbow') item.price = 4321;
      }
      // Protege o preço do Longbow para ele aparecer como protegido.
      await call(itemRoute.PUT, 'editor', {
        body: { price: 777 },
        params: { slug: 'longbow' },
      });
      const report = await importer.importItems(preview, { apply: false });
      const byName = new Map(report.items.details.map((d) => [d.name, d]));
      const dirk = byName.get('Dirk');
      assert.equal(dirk?.status, 'updated');
      assert.deepEqual(
        dirk?.changes.find((c) => c.field === 'price'),
        {
          field: 'price',
          label: 'Custo',
          before: '150',
          after: '1.234',
          protected: false,
        }
      );
      const longbow = byName.get('Longbow');
      assert.equal(longbow?.status, 'protected');
      assert.equal(longbow?.changes[0].protected, true);
      assert.equal(
        report.items.details.filter((d) => d.status === 'updated').length,
        report.items.updated
      );
      assert.equal(
        report.items.details.filter((d) => d.status === 'unchanged').length,
        report.items.unchanged
      );
      assert.equal(
        report.items.details.filter((d) => d.status === 'protected').length,
        report.items.protected
      );
      // Dry-run não grava.
      assert.equal((await find('dirk'))?.price, 150);
    });
  } finally {
    await wipe();
    patchable._load = originalLoad;
    await disconnectDB();
  }

  console.log(`\n${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
