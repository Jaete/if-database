/**
 * Criar e excluir categorias do app pelas rotas, contra o banco REAL, mas só em
 * coleções temporárias (`zz_test_catc_*`): os modelos de item, efeito, categoria
 * e usuário são registrados sobre elas antes de importar as rotas; a sessão é
 * simulada. Nada das coleções de verdade é lido ou gravado e o fórum nunca é
 * acessado. Tudo o que o teste cria leva o marcador `zz-cols-test` e as coleções
 * são apagadas no fim.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:item-category-create:db`; sem a
 * variável, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import Module from 'node:module';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import type { IColumnDef } from '../lib/itemColumns';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const MARK = 'zz-cols-test';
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

const def = (
  id: string,
  label: string,
  role: string | null,
  type: string,
  more: Doc = {}
) => ({ id, label, role, type, ...more });

async function main() {
  await connectDB();
  const { default: ItemSchema } = await import('../db/items/schema');
  const { default: EffectSchema } = await import('../db/itemEffects/schema');
  const { default: CategorySchema } =
    await import('../db/itemCategories/schema');
  const { default: UserSchema } = await import('../db/users/schema');

  const conn = mongoose.connection;
  const models = {
    items: conn.model('Item', ItemSchema, 'zz_test_catc_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_catc_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_catc_categories'
    ),
    users: conn.model('ZzCatcUser', UserSchema, 'zz_test_catc_users'),
  } as unknown as Record<
    'items' | 'effects' | 'categories' | 'users',
    Model<Doc>
  >;
  FakeUser = models.users;
  for (const m of Object.values(models)) {
    assert.ok(m.collection.name.startsWith('zz_test_catc_'), m.collection.name);
  }
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_catc_items'
  );
  assert.equal(
    (await import('../db/itemCategories/itemCategories')).default.collection
      .name,
    'zz_test_catc_categories'
  );

  const { signToken } = await import('../services/auth.service');
  const { toCategoryView, customColumnsOf, shopIdOf } =
    await import('../lib/itemCatalog');
  const categoriesRoute = await import('../app/api/item-categories/route');
  const categoryRoute = await import('../app/api/item-categories/[key]/route');
  const itemsRoute = await import('../app/api/items/route');
  const itemsBySlug = await import('../app/api/items/[slug]/route');

  const wipe = async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  };
  const dropAll = async () => {
    for (const model of Object.values(models)) {
      await model.collection.drop().catch(() => undefined);
    }
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void dropAll().finally(() => process.exit(1)));
  }
  await wipe();
  for (const model of Object.values(models)) await model.init();

  const token = (username: string, role: string) =>
    signToken({ username, role, provider: 'local' });
  await models.users.create([
    { username: `${MARK}-admin`, role: 'admin' },
    { username: `${MARK}-editor`, role: 'editor' },
    { username: `${MARK}-viewer`, role: 'viewer' },
  ]);
  const as = {
    anon: null,
    viewer: token(`${MARK}-viewer`, 'viewer'),
    editor: token(`${MARK}-editor`, 'editor'),
    admin: token(`${MARK}-admin`, 'admin'),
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
  const create = (body: Doc, who: keyof typeof as = 'editor') =>
    call(categoriesRoute.POST, who, { body });
  const remove = (key: string, who: keyof typeof as = 'editor') =>
    call(categoryRoute.DELETE, who, { params: { key } });
  const putCat = (key: string, body: Doc) =>
    call(categoryRoute.PUT, 'editor', { body, params: { key } });
  const postItem = (body: Doc) => call(itemsRoute.POST, 'editor', { body });
  const cat = (key: string) => models.categories.findOne({ key }).lean<Doc>();

  const valid = (extra: Doc = {}) => ({
    name: `${MARK} Poções`,
    shop: 't20',
    kind: 'consumable',
    description: 'Frascos.',
    ...extra,
  });
  const customDefs = () => [
    def('nome', 'Nome', 'name', 'text', { required: true }),
    def('preco', 'Preço', 'price', 'gil'),
    def('efeito', 'Efeito', null, 'longtext'),
    def('duracao', 'Duração', null, 'number', { unit: 'turnos' }),
    def('raridade', 'Raridade', null, 'select', {
      options: ['Comum', 'Raro'],
    }),
  ];
  let createdKey = '';

  try {
    await test('só a staff cria e exclui categoria', async () => {
      for (const who of ['anon', 'viewer'] as const) {
        assert.equal((await create(valid(), who)).status, 403, who);
        assert.equal((await remove('app:x', who)).status, 403, who);
      }
      assert.equal(await models.categories.countDocuments(), 0);
    });

    await test('POST válido: key app:<slug>, topic app, loja e colunas padrão', async () => {
      const res = await create(valid());
      assert.equal(res.status, 200, JSON.stringify(res.body));
      createdKey = String(res.body.key);
      assert.equal(createdKey, `app:${MARK}-pocoes`);
      const doc = (await cat(createdKey)) as Doc;
      assert.equal(doc.topic, 'app');
      assert.equal(doc.shop, 't20');
      assert.equal(doc.kind, 'consumable');
      assert.equal(doc.offShop, false);
      assert.deepEqual(doc.curatedFields, []);
      assert.equal((doc.source as Doc).source, 'app');
      const defs = doc.columnDefs as IColumnDef[];
      assert.deepEqual(
        defs.map((d) => [d.id, d.role, d.type]),
        [
          ['nome', 'name', 'text'],
          ['preco', 'price', 'gil'],
        ]
      );
      assert.deepEqual(doc.columns, ['Nome', 'Preço']);
      // Só inventário: sem slots nem duas mãos num tipo não equipável.
      assert.deepEqual(doc.defaultSlots, []);
      assert.equal(doc.twoHanded, false);
    });

    await test('a view vê a loja escolhida e as colunas gravadas', async () => {
      const view = toCategoryView((await cat(createdKey)) as Doc, true);
      assert.equal(view.shop, 't20');
      assert.equal(view.hasStoredColumnDefs, true);
      assert.equal(view.isApp, true);
      assert.equal(shopIdOf(view), 't20');
      assert.equal(shopIdOf({ topic: 't17', shop: null }), 't17');
      assert.equal(shopIdOf({ topic: 't17', shop: 'zz' }), 't17');
    });

    await test('o mesmo nome ganha slug e key únicos', async () => {
      const second = await create(valid());
      assert.equal(second.status, 200);
      assert.equal(second.body.key, `app:${MARK}-pocoes-2`);
      const third = await create(valid({ name: `${MARK} POÇÕES` }));
      assert.equal(third.body.key, `app:${MARK}-pocoes-3`);
      assert.equal(await models.categories.countDocuments(), 3);
    });

    await test('colunas próprias: três tipos e uma ligada a papel', async () => {
      const res = await create(
        valid({ name: `${MARK} Elixires`, columnDefs: customDefs() })
      );
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const doc = (await cat(String(res.body.key))) as Doc;
      assert.equal((doc.columnDefs as IColumnDef[]).length, 5);
      const view = toCategoryView(doc, false);
      assert.deepEqual(
        customColumnsOf(view).map((c) => c.key),
        ['efeito', 'duracao', 'raridade']
      );
    });

    await test('campos extras são ignorados; não grava origem nem curadoria', async () => {
      const res = await create(
        valid({
          name: `${MARK} Extras`,
          topic: 't17',
          source: { source: 'forum', topic: 't17', post: 1, key: 'x' },
          curatedFields: ['name'],
          offShop: true,
          key: 't17:hack',
          slug: 'hack',
          columns: ['Hack'],
          properties: ['x'],
          defaultSlots: ['hand'],
          twoHanded: true,
          $set: { foo: 1 },
          __proto__: { polluted: true },
        })
      );
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.key, `app:${MARK}-extras`);
      const doc = (await cat(String(res.body.key))) as Doc;
      assert.equal(doc.topic, 'app');
      assert.equal((doc.source as Doc).source, 'app');
      assert.deepEqual(doc.curatedFields, []);
      assert.equal(doc.offShop, false);
      assert.deepEqual(doc.columns, ['Nome', 'Preço']);
      assert.deepEqual(doc.properties, []);
      assert.deepEqual(doc.defaultSlots, []);
      assert.equal(doc.twoHanded, false);
      assert.equal(await cat('t17:hack'), null);
    });

    await test('tipo equipável aceita slots padrão; duas mãos só em arma', async () => {
      const gear = await create(
        valid({
          name: `${MARK} Capas`,
          kind: 'gear',
          defaultSlots: ['torso'],
          twoHanded: true,
        })
      );
      const gearDoc = (await cat(String(gear.body.key))) as Doc;
      assert.deepEqual(gearDoc.defaultSlots, ['torso']);
      assert.equal(gearDoc.twoHanded, false);
      const sword = await create(
        valid({
          name: `${MARK} Montantes`,
          kind: 'weapon',
          defaultSlots: ['hand'],
          twoHanded: true,
        })
      );
      const swordDoc = (await cat(String(sword.body.key))) as Doc;
      assert.deepEqual(swordDoc.defaultSlots, ['hand']);
      assert.equal(swordDoc.twoHanded, true);
      const bad = await create(
        valid({ kind: 'weapon', defaultSlots: ['cabeça'] })
      );
      assert.equal(bad.status, 400);
    });

    await test('entradas inválidas: 400 com mensagem em português', async () => {
      const cases: [string, Doc, RegExp][] = [
        ['sem nome', valid({ name: '  ' }), /nome/i],
        ['nome longo', valid({ name: 'x'.repeat(81) }), /80/],
        ['sem loja', valid({ shop: '' }), /loja/i],
        ['loja inexistente', valid({ shop: 'zz99' }), /Loja desconhecida/],
        ['tipo inexistente', valid({ kind: 'dragao' }), /tipo/i],
        ['descrição longa', valid({ description: 'x'.repeat(2001) }), /2000/],
        ['colunas: não é lista', valid({ columnDefs: 'x' }), /Colunas/],
        [
          'colunas sem nome',
          valid({ columnDefs: [def('cor', 'Cor', null, 'text')] }),
          /nome/i,
        ],
        [
          'id proibido',
          valid({
            columnDefs: [
              def('nome', 'Nome', 'name', 'text'),
              def('constructor', 'Ctor', null, 'text'),
            ],
          }),
          /identificador/,
        ],
        [
          'lista sem opção',
          valid({
            columnDefs: [
              def('nome', 'Nome', 'name', 'text'),
              def('tipo', 'Tipo', null, 'select'),
            ],
          }),
          /opção/,
        ],
        [
          'papel repetido',
          valid({
            columnDefs: [
              def('nome', 'Nome', 'name', 'text'),
              def('preco', 'Preço', 'price', 'gil'),
              def('custo', 'Custo', 'price', 'gil'),
            ],
          }),
          /papel/,
        ],
        ['banner inválido', valid({ banner: 'javascript:alert(1)' }), /Imagem/],
      ];
      for (const [label, body, message] of cases) {
        const res = await create(body);
        assert.equal(res.status, 400, label);
        assert.match(String(res.body.error), message, label);
      }
    });

    await test('limite de 30 colunas', async () => {
      const many = (n: number) => [
        def('nome', 'Nome', 'name', 'text'),
        ...Array.from({ length: n - 1 }, (_, i) =>
          def(`col${i}`, `Col ${i}`, null, 'text')
        ),
      ];
      const full = await create(
        valid({ name: `${MARK} Trinta`, columnDefs: many(30) })
      );
      assert.equal(full.status, 200, JSON.stringify(full.body));
      const over = await create(valid({ columnDefs: many(31) }));
      assert.equal(over.status, 400);
      assert.match(String(over.body.error), /30/);
    });

    await test('item numa categoria criada: só inventário e extras validados', async () => {
      const made = await create(
        valid({ name: `${MARK} Frascos`, columnDefs: customDefs() })
      );
      const key = String(made.body.key);
      const doc = (await cat(key)) as Doc;
      const ok = await postItem({
        name: `${MARK} Poção`,
        kind: 'consumable',
        categoryId: String(doc._id),
        price: 50,
        extra: { efeito: 'Cura', duracao: '3', raridade: 'Raro' },
      });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      const saved = (await models.items
        .findOne({
          slug: ok.body.slug,
        })
        .lean()) as Doc;
      assert.deepEqual(saved.extra, {
        efeito: 'Cura',
        duracao: 3,
        raridade: 'Raro',
      });
      assert.deepEqual(saved.slots, []);
      assert.equal(saved.weapon, null);
      assert.equal(saved.armor, null);
      assert.deepEqual(saved.effects, []);
      assert.equal(saved.kind, 'consumable');
      assert.equal((saved.source as Doc).source, 'app');

      const badOption = await postItem({
        name: `${MARK} Ruim`,
        kind: 'consumable',
        categoryId: String(doc._id),
        extra: { raridade: 'Lendário' },
      });
      assert.equal(badOption.status, 400);
      const unknown = await postItem({
        name: `${MARK} Ruim 2`,
        kind: 'consumable',
        categoryId: String(doc._id),
        extra: { naoExiste: 'x' },
      });
      assert.equal(unknown.status, 400);
      // Sem preço nem coluna extra: a categoria não exige campo tipado.
      const bare = await postItem({
        name: `${MARK} Simples`,
        kind: 'consumable',
        categoryId: String(doc._id),
      });
      assert.equal(bare.status, 200, JSON.stringify(bare.body));
    });

    await test('PUT nas colunas da categoria criada vale de imediato', async () => {
      const key = createdKey;
      const doc = (await cat(key)) as Doc;
      const next = [
        ...(doc.columnDefs as Doc[]),
        def('cor', 'Cor', null, 'text'),
      ];
      const res = await putCat(key, {
        columnDefs: next,
        expectedUpdatedAt: new Date(doc.updatedAt as Date).toISOString(),
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const view = toCategoryView((await cat(key)) as Doc, false);
      assert.deepEqual(
        customColumnsOf(view).map((c) => c.key),
        ['cor']
      );
      const stale = await putCat(key, {
        columnDefs: next,
        expectedUpdatedAt: new Date(doc.updatedAt as Date).toISOString(),
      });
      assert.equal(stale.status, 409);
      assert.equal(stale.body.code, 'category-changed');
    });

    await test('DELETE: categoria do app vazia sai', async () => {
      const made = await create(valid({ name: `${MARK} Vazia` }));
      const key = String(made.body.key);
      const res = await remove(key);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(await cat(key), null);
    });

    await test('DELETE: com itens, 409 com a contagem', async () => {
      const key = `app:${MARK}-frascos`;
      const res = await remove(key);
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'category-has-items');
      assert.deepEqual(res.body.details, { items: 2 });
      assert.match(String(res.body.error), /2 itens/);
      assert.ok(await cat(key));
      // Item fora da loja também conta.
      await models.items.updateMany({}, { $set: { offShop: true } });
      assert.equal((await remove(key)).status, 409);
      await models.items.updateMany({}, { $set: { offShop: false } });
    });

    await test('DELETE: categoria do fórum e inexistente', async () => {
      const forumKey = `t99:${MARK}`;
      await models.categories.create({
        name: `${MARK} fórum`,
        slug: `${MARK}-f`,
        key: forumKey,
        topic: 't99',
        kind: 'misc',
        columns: ['Item'],
        source: { source: 'forum', topic: 't99', post: 1, key: forumKey },
      });
      const forum = await remove(forumKey);
      assert.equal(forum.status, 409);
      assert.equal(forum.body.code, 'category-from-forum');
      assert.match(String(forum.body.error), /fórum/);
      assert.ok(await cat(forumKey));
      const gone = await remove(`app:${MARK}-nao-existe`);
      assert.equal(gone.status, 404);
    });

    await test('categoria criada some da leitura pública depois de excluída', async () => {
      const made = await create(valid({ name: `${MARK} Passageira` }));
      const key = String(made.body.key);
      assert.ok(await cat(key));
      await remove(key);
      assert.equal(
        await models.categories.countDocuments({
          key: { $regex: 'passageira' },
        }),
        0
      );
    });

    await test('visitante não vê categoria do app ainda vazia (GET /api/items e serviço)', async () => {
      const { getCatalog } = await import('../services/itemCatalog.service');
      const made = await create(valid({ name: `${MARK} Rascunho` }));
      const draftKey = String(made.body.key);
      const names = async (staff: boolean) =>
        (await getCatalog(staff)).categories.map((c) => c.key);
      assert.ok(!(await names(false)).includes(draftKey));
      assert.ok((await names(true)).includes(draftKey));
      // Pela rota, sem sessão e com a staff.
      currentToken = as.anon;
      const anon = (await (await itemsRoute.GET()).json()) as {
        categories: { key: string; name: string }[];
      };
      assert.ok(!anon.categories.some((c) => c.name.includes('Rascunho')));
      currentToken = as.editor;
      const staff = (await (await itemsRoute.GET()).json()) as typeof anon;
      assert.ok(staff.categories.some((c) => c.key === draftKey));
      // Com item, o visitante a vê; categoria do fórum vazia continua à vista.
      const doc = (await cat(draftKey)) as Doc;
      const item = await postItem({
        name: `${MARK} Primeiro`,
        kind: 'misc',
        categoryId: String(doc._id),
      });
      assert.equal(item.status, 200, JSON.stringify(item.body));
      assert.ok((await names(false)).includes(draftKey));
      assert.ok((await names(false)).includes(`t99:${MARK}`));
    });

    await test('coluna de link recusa javascript: e data: no POST e no PUT', async () => {
      const made = await create(
        valid({
          name: `${MARK} Links`,
          columnDefs: [
            def('nome', 'Nome', 'name', 'text'),
            def('site', 'Site', null, 'text', { asLink: true }),
          ],
        })
      );
      assert.equal(made.status, 200, JSON.stringify(made.body));
      const doc = (await cat(String(made.body.key))) as Doc;
      const base = { kind: 'misc', categoryId: String(doc._id) };
      for (const bad of ['javascript:alert(1)', 'data:text/html,x']) {
        const res = await postItem({
          ...base,
          name: `${MARK} Ruim`,
          extra: { site: bad },
        });
        assert.equal(res.status, 400, bad);
        assert.match(String(res.body.error), /http:\/\/ ou https:\/\//);
      }
      const ok = await postItem({
        ...base,
        name: `${MARK} Bom`,
        extra: { site: 'https://exemplo.com/a' },
      });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      const put = await call(itemsBySlug.PUT, 'editor', {
        body: { extra: { site: 'javascript:alert(1)' } },
        params: { slug: String(ok.body.slug) },
      });
      assert.equal(put.status, 400);
      const saved = (await models.items
        .findOne({ slug: ok.body.slug })
        .lean()) as Doc;
      assert.deepEqual(saved.extra, { site: 'https://exemplo.com/a' });
    });

    await test('só inventário: dano, CA e slots descartados sem a coluna do papel', async () => {
      const plain = await create(valid({ name: `${MARK} Inventário` }));
      const plainDoc = (await cat(String(plain.body.key))) as Doc;
      const body = {
        kind: 'weapon',
        categoryId: String(plainDoc._id),
        damageRaw: 'd8 + 2',
        armorRaw: '12',
        slots: ['hand'],
        twoHanded: true,
        weapon: { damage: null, range: 5 },
      };
      const res = await postItem({ ...body, name: `${MARK} Faca` });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const saved = (await models.items
        .findOne({ slug: res.body.slug })
        .lean()) as Doc;
      assert.equal(saved.weapon, null);
      assert.equal(saved.armor, null);
      assert.deepEqual(saved.slots, []);
      assert.equal(saved.twoHanded, false);
      const put = await call(itemsBySlug.PUT, 'editor', {
        body: { damageRaw: 'd10', slots: ['hand'], description: 'Afiada.' },
        params: { slug: String(res.body.slug) },
      });
      assert.equal(put.status, 200, JSON.stringify(put.body));
      const after = (await models.items
        .findOne({ slug: res.body.slug })
        .lean()) as Doc;
      assert.equal(after.weapon, null);
      assert.deepEqual(after.slots, []);
      assert.equal(after.description, 'Afiada.');

      // Com a coluna de dano, o dano vale; a CA continua descartada.
      const armed = await create(
        valid({
          name: `${MARK} Armas do app`,
          kind: 'weapon',
          columnDefs: [
            def('nome', 'Nome', 'name', 'text'),
            def('dano', 'Dano', 'damage', 'text'),
          ],
        })
      );
      const armedDoc = (await cat(String(armed.body.key))) as Doc;
      const sword = await postItem({
        ...body,
        categoryId: String(armedDoc._id),
        name: `${MARK} Espada`,
      });
      assert.equal(sword.status, 200, JSON.stringify(sword.body));
      const swordDoc = (await models.items
        .findOne({ slug: sword.body.slug })
        .lean()) as Doc;
      assert.ok(swordDoc.weapon);
      assert.equal(swordDoc.armor, null);
      assert.deepEqual(swordDoc.slots, ['hand']);
    });

    await test('categoria do fórum não muda: dano e slots seguem valendo', async () => {
      const forumKey = `t99:${MARK}`;
      const forum = (await cat(forumKey)) as Doc;
      const res = await postItem({
        name: `${MARK} Arco do fórum`,
        kind: 'weapon',
        categoryId: String(forum._id),
        damageRaw: 'd6',
        slots: ['hand'],
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const saved = (await models.items
        .findOne({ slug: res.body.slug })
        .lean()) as Doc;
      assert.ok(saved.weapon);
      assert.deepEqual(saved.slots, ['hand']);
    });

    await test('olho: table:false grava e vale em categoria do fórum; papel salvo não sai', async () => {
      const { isRoleHidden } = await import('../lib/itemCatalog');
      const { deriveColumnDefs } = await import('../lib/itemColumns');
      const key = `t98:${MARK}`;
      await models.categories.create({
        name: `${MARK} Arcos`,
        slug: `${MARK}-arcos`,
        key,
        topic: 't98',
        kind: 'weapon',
        columns: ['Item', 'Tier', 'Custo', 'Efeito'],
        source: { source: 'forum', topic: 't98', post: 1, key },
      });
      const before = toCategoryView((await cat(key)) as Doc, true);
      assert.equal(isRoleHidden(before, 'price'), false);
      const defs = deriveColumnDefs(['Item', 'Tier', 'Custo', 'Efeito']).map(
        (d) => (d.role === 'price' ? { ...d, table: false } : d)
      );
      const res = await putCat(key, { columnDefs: defs });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const after = toCategoryView((await cat(key)) as Doc, true);
      assert.equal(isRoleHidden(after, 'price'), true);
      assert.equal(isRoleHidden(after, 'tier'), false);
      // Tirar a coluna com papel já salva: 409.
      const without = defs.filter((d) => d.role !== 'price');
      const locked = await putCat(key, { columnDefs: without, confirm: true });
      assert.equal(locked.status, 409, JSON.stringify(locked.body));
      assert.equal(locked.body.code, 'column-role-locked');
    });
    await test('POST recusa coluna com papel do formato novo (range, image...)', async () => {
      for (const [role, type] of [
        ['range', 'text'],
        ['image', 'text'],
        ['properties', 'text'],
        ['packSize', 'number'],
      ]) {
        const before = await models.categories.countDocuments();
        const res = await create(
          valid({
            name: `${MARK} V2 ${role}`,
            columnDefs: [...customDefs(), def('novo', 'Novo', role, type)],
          })
        );
        assert.equal(res.status, 400, role);
        assert.match(String(res.body.error), /ainda não está disponível/);
        assert.equal(await models.categories.countDocuments(), before);
      }
    });
  } finally {
    await dropAll();
    patchable._load = originalLoad;
    await disconnectDB();
  }

  console.log(`\n${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
