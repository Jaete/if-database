/**
 * Colunas genéricas das categorias (`columnDefs`) pelas rotas, contra o banco
 * REAL, mas só em coleções temporárias (`zz_test_cols_*`): os modelos de item,
 * efeito, categoria e usuário são registrados sobre elas antes de importar as
 * rotas; a sessão é simulada. Nada das coleções de verdade é lido ou gravado e
 * o fórum nunca é acessado. Tudo o que o teste cria leva o marcador
 * `zz-cols-test` e as coleções são apagadas no fim.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:item-columns:db`; sem a variável, recusa.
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
    items: conn.model('Item', ItemSchema, 'zz_test_cols_items'),
    effects: conn.model('ItemEffect', EffectSchema, 'zz_test_cols_effects'),
    categories: conn.model(
      'ItemCategory',
      CategorySchema,
      'zz_test_cols_categories'
    ),
    users: conn.model('ZzColsUser', UserSchema, 'zz_test_cols_users'),
  } as unknown as Record<
    'items' | 'effects' | 'categories' | 'users',
    Model<Doc>
  >;
  FakeUser = models.users;
  for (const m of Object.values(models)) {
    assert.ok(m.collection.name.startsWith('zz_test_cols_'), m.collection.name);
  }
  assert.equal(
    (await import('../db/items/items')).default.collection.name,
    'zz_test_cols_items'
  );
  assert.equal(
    (await import('../db/itemCategories/itemCategories')).default.collection
      .name,
    'zz_test_cols_categories'
  );

  const { signToken } = await import('../services/auth.service');
  const { toCategoryView } = await import('../lib/itemCatalog');
  const itemsRoute = await import('../app/api/items/route');
  const itemRoute = await import('../app/api/items/[slug]/route');
  const categoryRoute = await import('../app/api/item-categories/[key]/route');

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
  const putCat = (key: string, body: Doc, who: keyof typeof as = 'editor') =>
    call(categoryRoute.PUT, who, { body, params: { key } });
  const postItem = (body: Doc) => call(itemsRoute.POST, 'editor', { body });
  const putItem = (slug: string, body: Doc) =>
    call(itemRoute.PUT, 'editor', { body, params: { slug } });
  const cat = (key: string) => models.categories.findOne({ key }).lean<Doc>();
  const item = (slug: string) => models.items.findOne({ slug }).lean<Doc>();
  const storedDefs = async (key: string) =>
    (await cat(key))?.columnDefs as IColumnDef[];

  const appKey = `app:${MARK}`;
  const forumKey = `t99:${MARK}`;
  const baseDefs = () => [
    def('nome', 'Nome', 'name', 'text', { required: true }),
    def('preco', 'Preço', 'price', 'gil'),
    def('cor', 'Cor', null, 'text'),
    def('peso', 'Peso', null, 'number', { unit: 'kg' }),
    def('ativo', 'Ativo', null, 'bool'),
    def('tipo', 'Tipo', null, 'select', { options: ['A', 'B', 'C'] }),
  ];

  const seed = async () => {
    await models.items.deleteMany({});
    await models.categories.deleteMany({});
    const [app, forum] = await models.categories.create([
      {
        name: `${MARK} app`,
        slug: MARK,
        key: appKey,
        topic: 'app',
        kind: 'misc',
        columns: ['Nome', 'Preço', 'Cor', 'Peso', 'Ativo', 'Tipo'],
        columnDefs: baseDefs(),
        source: { source: 'app', topic: 'app', post: null, key: appKey },
      },
      {
        name: `${MARK} fórum`,
        slug: `${MARK}-f`,
        key: forumKey,
        topic: 't99',
        kind: 'misc',
        columns: ['Item', 'Custo', 'Alcance'],
        source: { source: 'forum', topic: 't99', post: 1, key: forumKey },
      },
    ]);
    const mk = (
      slug: string,
      category: Doc,
      extra: Doc,
      source: 'app' | 'forum' = 'app'
    ) => ({
      name: `${MARK} ${slug}`,
      slug,
      kind: 'misc',
      categoryId: category._id,
      categoryKey: category.key,
      categoryName: category.name,
      shop: String(category.topic),
      price: 10,
      extra,
      source: { source, topic: 't', post: null, key: slug },
    });
    await models.items.create([
      mk(`${MARK}-1`, app, { cor: 'Azul', peso: 3, ativo: true, tipo: 'A' }),
      mk(`${MARK}-2`, app, {
        cor: 'Verde',
        peso: 4.5,
        ativo: false,
        tipo: 'B',
      }),
      mk(`${MARK}-3`, app, { peso: 1 }),
      mk(
        `${MARK}-f1`,
        forum,
        { alcance: '3m', formatoTabela: 'html-table' },
        'forum'
      ),
      mk(`${MARK}-f2`, forum, { alcance: '4m' }, 'forum'),
    ]);
  };

  try {
    await seed();

    await test('visão da categoria: columnDefs sempre preenchido', async () => {
      const app = toCategoryView((await cat(appKey))!, true);
      assert.equal(app.hasStoredColumnDefs, true);
      assert.equal(app.columnDefs.length, 6);
      const forum = toCategoryView((await cat(forumKey))!, true);
      assert.equal(forum.hasStoredColumnDefs, false);
      assert.deepEqual(
        forum.columnDefs.map((d) => [d.label, d.role]),
        [
          ['Item', 'name'],
          ['Custo', 'price'],
          ['Alcance', null],
        ]
      );
      assert.deepEqual(forum.columns, ['Item', 'Custo', 'Alcance']);
      assert.equal(forum.shop, null);
    });

    await test('não-staff recebe 403 ao gravar colunas e itens', async () => {
      for (const who of ['anon', 'viewer'] as const) {
        const a = await putCat(appKey, { columnDefs: baseDefs() }, who);
        assert.equal(a.status, 403, who);
        const b = await call(itemsRoute.POST, who, { body: { name: 'X' } });
        assert.equal(b.status, 403, who);
      }
    });

    await test('PUT com columnDefs válido: só o rótulo muda; columns acompanha (app)', async () => {
      const defs = baseDefs().map((d) =>
        d.id === 'cor' ? { ...d, label: 'Cor do item' } : d
      );
      const res = await putCat(appKey, { columnDefs: defs });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const saved = await storedDefs(appKey);
      assert.equal(saved.find((d) => d.id === 'cor')?.label, 'Cor do item');
      assert.deepEqual((await cat(appKey))?.columns, [
        'Nome',
        'Preço',
        'Cor do item',
        'Peso',
        'Ativo',
        'Tipo',
      ]);
      // Renomear não mexe nos dados.
      assert.equal(((await item(`${MARK}-1`))?.extra as Doc).cor, 'Azul');
    });

    await test('400: id e papel não mudam; papel inválido; chave proibida', async () => {
      const cases: [string, Doc[]][] = [
        [
          'papel trocado',
          baseDefs().map((d) =>
            d.id === 'cor' ? { ...d, role: 'target' } : d
          ),
        ],
        [
          'papel da coluna com papel trocado',
          baseDefs().map((d) =>
            d.id === 'preco'
              ? { ...d, role: 'availability', type: 'number' }
              : d
          ),
        ],
        ['chave proibida', [...baseDefs(), def('a$b', 'Ruim', null, 'text')]],
        ['id repetido', [...baseDefs(), def('cor', 'Cor 2', null, 'text')]],
        [
          'tipo que não serve ao papel',
          baseDefs().map((d) =>
            d.id === 'preco' ? { ...d, type: 'bool' } : d
          ),
        ],
        [
          'sem coluna de nome',
          baseDefs().map((d) => (d.id === 'nome' ? { ...d, role: null } : d)),
        ],
      ];
      for (const [name, defs] of cases) {
        const res = await putCat(appKey, { columnDefs: defs });
        assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
      }
      const before = await storedDefs(appKey);
      assert.equal(before.find((d) => d.id === 'preco')?.role, 'price');
    });

    await test('coluna com papel nunca sai (409), nem com confirm', async () => {
      const without = baseDefs().filter((d) => d.id !== 'preco');
      for (const confirm of [false, true]) {
        const res = await putCat(appKey, { columnDefs: without, confirm });
        assert.equal(res.status, 409);
        assert.equal(res.body.code, 'column-role-locked');
        const removed = (
          res.body.details as {
            columnImpact: { removed: { id: string; blocked: boolean }[] };
          }
        ).columnImpact.removed;
        assert.deepEqual(removed, [
          {
            id: 'preco',
            label: 'Preço',
            role: 'price',
            withData: 0,
            blocked: true,
          },
        ]);
      }
      // Trocar o id de uma coluna com papel é removê-la: também recusado.
      const renamedId = baseDefs().map((d) =>
        d.id === 'preco' ? { ...d, id: 'custo' } : d
      );
      const res = await putCat(appKey, {
        columnDefs: renamedId,
        confirm: true,
      });
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'column-role-locked');
    });

    await test('remover coluna com dados: 409 com contagem; confirm apaga só a chave', async () => {
      const without = baseDefs().filter((d) => d.id !== 'cor');
      const refused = await putCat(appKey, { columnDefs: without });
      assert.equal(refused.status, 409);
      assert.equal(refused.body.code, 'column-defs-data');
      const impact = (
        refused.body.details as {
          columnImpact: { removed: { id: string; withData: number }[] };
        }
      ).columnImpact;
      assert.deepEqual(
        impact.removed.map((r) => [r.id, r.withData]),
        [['cor', 2]]
      );
      assert.match(String(refused.body.error), /2 itens/);
      // Recusado: nada mudou.
      assert.equal(((await item(`${MARK}-1`))?.extra as Doc).cor, 'Azul');
      assert.ok((await storedDefs(appKey)).some((d) => d.id === 'cor'));

      const ok = await putCat(appKey, { columnDefs: without, confirm: true });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      const extra = (await item(`${MARK}-1`))?.extra as Doc;
      assert.equal('cor' in extra, false);
      // Os outros dados e os campos tipados ficam.
      assert.equal(extra.peso, 3);
      assert.equal(extra.ativo, true);
      assert.equal((await item(`${MARK}-1`))?.price, 10);
      assert.equal(((await item(`${MARK}-2`))?.extra as Doc).cor, undefined);
      assert.ok(!(await storedDefs(appKey)).some((d) => d.id === 'cor'));
    });

    await test('remover coluna sem dados passa direto', async () => {
      const defs = (await storedDefs(appKey)).filter((d) => d.id !== 'ativo');
      // `ativo` tem dados nos itens 1 e 2: pede confirmação; aqui só `tipo` sem.
      await models.items.updateMany({}, { $unset: { 'extra.tipo': '' } });
      const noType = defs.concat(
        (await storedDefs(appKey)).filter((d) => d.id === 'ativo')
      );
      const res = await putCat(appKey, {
        columnDefs: noType.filter((d) => d.id !== 'tipo'),
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.ok(!(await storedDefs(appKey)).some((d) => d.id === 'tipo'));
      // Devolve a coluna `tipo` para os próximos testes.
      const back = await putCat(appKey, {
        columnDefs: baseDefs().filter((d) => d.id !== 'cor'),
      });
      assert.equal(back.status, 200, JSON.stringify(back.body));
    });

    await test('mudar o tipo com perda: 409 com contagens e exemplos; confirm converte', async () => {
      await models.items.updateOne(
        { slug: `${MARK}-1` },
        { $set: { 'extra.peso': 'pesado', 'extra.tipo': 'A' } }
      );
      await models.items.updateOne(
        { slug: `${MARK}-2` },
        { $set: { 'extra.peso': '1.234,5' } }
      );
      const defs = (await storedDefs(appKey)).map((d) =>
        d.id === 'peso'
          ? ({
              id: 'peso',
              label: 'Peso',
              role: null,
              type: 'text',
            } as unknown as IColumnDef)
          : d
      );
      // number -> text converte tudo (sem perda): sem confirm.
      const toText = await putCat(appKey, { columnDefs: defs });
      assert.equal(toText.status, 200, JSON.stringify(toText.body));
      assert.equal(((await item(`${MARK}-2`))?.extra as Doc).peso, '1.234,5');

      // text -> number: "pesado" se perde, "1.234,5" converte.
      const toNumber = (await storedDefs(appKey)).map((d) =>
        d.id === 'peso' ? { ...d, type: 'number' } : d
      );
      const refused = await putCat(appKey, { columnDefs: toNumber });
      assert.equal(refused.status, 409);
      const t = (
        refused.body.details as {
          columnImpact: {
            typeChanges: {
              id: string;
              converted: number;
              lost: number;
              empty: number;
              examples: unknown[];
            }[];
          };
        }
      ).columnImpact.typeChanges[0];
      assert.equal(t.id, 'peso');
      assert.equal(t.lost, 1);
      assert.equal(t.converted, 2);
      assert.equal(t.empty, 0);
      assert.ok(t.examples.length > 0 && t.examples.length <= 3);
      assert.equal(((await item(`${MARK}-1`))?.extra as Doc).peso, 'pesado');

      const ok = await putCat(appKey, { columnDefs: toNumber, confirm: true });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.equal('peso' in ((await item(`${MARK}-1`))?.extra as Doc), false);
      assert.equal(((await item(`${MARK}-2`))?.extra as Doc).peso, 1234.5);
      // O campo tipado não é tocado.
      assert.equal((await item(`${MARK}-1`))?.price, 10);
    });

    await test('tirar uma opção em uso de um select perde o valor, com confirm', async () => {
      await models.items.updateOne(
        { slug: `${MARK}-2` },
        { $set: { 'extra.tipo': 'B' } }
      );
      const defs = (await storedDefs(appKey)).map((d) =>
        d.id === 'tipo' ? { ...d, options: ['B', 'C'] } : d
      );
      const refused = await putCat(appKey, { columnDefs: defs });
      assert.equal(refused.status, 409);
      const ok = await putCat(appKey, { columnDefs: defs, confirm: true });
      assert.equal(ok.status, 200);
      assert.equal('tipo' in ((await item(`${MARK}-1`))?.extra as Doc), false);
      assert.equal(((await item(`${MARK}-2`))?.extra as Doc).tipo, 'B');
    });

    await test('expectedUpdatedAt desatualizado: 409; atual: passa', async () => {
      const row = (await cat(appKey))!;
      const stale = new Date(
        (row.updatedAt as Date).getTime() - 60_000
      ).toISOString();
      const defs = (await storedDefs(appKey)).map((d) =>
        d.id === 'ativo' ? { ...d, label: 'Ativo?' } : d
      );
      const refused = await putCat(appKey, {
        columnDefs: defs,
        expectedUpdatedAt: stale,
      });
      assert.equal(refused.status, 409);
      assert.equal(refused.body.code, 'category-changed');
      assert.match(String(refused.body.error), /A categoria mudou/);
      assert.equal(
        (await storedDefs(appKey)).find((d) => d.id === 'ativo')?.label,
        'Ativo'
      );
      const bad = await putCat(appKey, {
        columnDefs: defs,
        expectedUpdatedAt: 'xx',
      });
      assert.equal(bad.status, 400);
      const ok = await putCat(appKey, {
        columnDefs: defs,
        expectedUpdatedAt: (row.updatedAt as Date).toISOString(),
      });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      // Reenviar o mesmo token agora está velho.
      const again = await putCat(appKey, {
        columnDefs: defs.map((d) =>
          d.id === 'ativo' ? { ...d, label: 'Ativo!' } : d
        ),
        expectedUpdatedAt: (row.updatedAt as Date).toISOString(),
      });
      assert.equal(again.status, 409);
    });

    await test('categoria do fórum: columnDefs não sobrescreve columns e protege itens', async () => {
      const before = (await cat(forumKey))?.columns;
      const defs = [
        def('item', 'Item', 'name', 'text', { required: true }),
        def('custo', 'Custo', 'price', 'gil'),
        def('alcance', 'Alcance', null, 'text'),
        def('nota', 'Nota', null, 'text'),
      ];
      const res = await putCat(forumKey, { columnDefs: defs });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.deepEqual((await cat(forumKey))?.columns, before);
      assert.equal((await storedDefs(forumKey)).length, 4);
      // Com colunas próprias, `columns` deixa de ser editável.
      const legacy = await putCat(forumKey, { columns: ['Item'] });
      assert.equal(legacy.status, 400);
      const both = await putCat(forumKey, { columnDefs: defs, columns: ['x'] });
      assert.equal(both.status, 400);
      // Remover coluna com dado: item do fórum fica com `extra` protegido.
      const without = defs.filter((d) => d.id !== 'alcance');
      const ok = await putCat(forumKey, { columnDefs: without, confirm: true });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      const f1 = await item(`${MARK}-f1`);
      assert.equal('alcance' in (f1?.extra as Doc), false);
      assert.ok((f1?.curatedFields as string[]).includes('extra'));
      // A chave órfã do importador não é apagada.
      assert.equal((f1?.extra as Doc).formatoTabela, 'html-table');
    });

    await test('item novo: extra fora das colunas é rejeitado; válido faz round-trip', async () => {
      const app = (await cat(appKey))!;
      const base = {
        name: `${MARK} novo`,
        categoryId: String(app._id),
        kind: 'misc',
      };
      const bad = await postItem({ ...base, extra: { naoExiste: 'x' } });
      assert.equal(bad.status, 400);
      assert.match(String(bad.body.error), /naoExiste/);
      // Chave de coluna com papel não é célula.
      const role = await postItem({ ...base, extra: { preco: 5 } });
      assert.equal(role.status, 400);
      // O corpo já chega sem chaves com `.`/`$` (`stripUnsafeKeys`): nunca gravam.
      const proto = await postItem({
        ...base,
        name: `${MARK} chave`,
        extra: { 'a.b': 1 },
      });
      if (proto.status === 200) {
        assert.deepEqual((await item(String(proto.body.slug)))?.extra, {});
      } else assert.equal(proto.status, 400);
      const invalid = await postItem({ ...base, extra: { peso: 'muito' } });
      assert.equal(invalid.status, 400);
      assert.equal(
        await models.items.countDocuments({ name: `${MARK} novo` }),
        0
      );

      const good = await postItem({
        ...base,
        extra: { peso: '2,5', ativo: 'sim', tipo: 'C' },
      });
      assert.equal(good.status, 200, JSON.stringify(good.body));
      const slug = String(good.body.slug);
      const row = await item(slug);
      assert.deepEqual(row?.extra, { peso: 2.5, ativo: true, tipo: 'C' });

      const edit = await putItem(slug, {
        extra: { peso: 7, ativo: false, tipo: 'B' },
      });
      assert.equal(edit.status, 200, JSON.stringify(edit.body));
      assert.deepEqual((await item(slug))?.extra, {
        peso: 7,
        ativo: false,
        tipo: 'B',
      });
      const noOption = await putItem(slug, { extra: { tipo: 'Z' } });
      assert.equal(noOption.status, 400);
      const unknown = await putItem(slug, { extra: { peso: 7, outra: 1 } });
      assert.equal(unknown.status, 400);
      assert.equal((await item(slug))?.price, null);
    });

    await test('categoria do fórum sem columnDefs usa as derivadas (todas text)', async () => {
      await models.categories.updateOne(
        { key: forumKey },
        { $unset: { columnDefs: '' } }
      );
      const forum = (await cat(forumKey))!;
      const base = {
        name: `${MARK} f novo`,
        categoryId: String(forum._id),
        kind: 'misc',
      };
      const ok = await postItem({ ...base, extra: { alcance: '5m' } });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.deepEqual((await item(String(ok.body.slug)))?.extra, {
        alcance: '5m',
      });
      const bad = await postItem({ ...base, extra: { nota: 'x' } });
      assert.equal(bad.status, 400);
      // O item do fórum com chave órfã igual à gravada edita sem perdê-la.
      const edit = await putItem(`${MARK}-f1`, {
        price: 20,
        extra: { alcance: '3m', formatoTabela: 'html-table' },
      });
      assert.equal(edit.status, 200, JSON.stringify(edit.body));
      const f1 = await item(`${MARK}-f1`);
      assert.equal(f1?.price, 20);
      assert.equal((f1?.extra as Doc).formatoTabela, 'html-table');
      const changed = await putItem(`${MARK}-f1`, {
        extra: { alcance: '3m', formatoTabela: 'outro' },
      });
      assert.equal(changed.status, 400);
    });

    await test('id herdado do protótipo é recusado e não é lido como valor', async () => {
      const { ownExtra, formatCell } = await import('../lib/itemCatalog');
      for (const id of ['toString', 'valueOf', 'hasOwnProperty']) {
        const res = await putCat(appKey, {
          columnDefs: [...baseDefs(), def(id, 'Herdado', null, 'text')],
        });
        assert.equal(res.status, 400, id);
      }
      const row = await item(`${MARK}-3`);
      const view = (await import('../lib/itemCatalog')).toItemView(
        row as never,
        false
      );
      assert.equal(ownExtra(view.extra, 'toString'), undefined);
      assert.equal(
        formatCell(undefined, ownExtra(view.extra, 'toString')),
        null
      );
      const post = await postItem({
        name: `${MARK} herdado`,
        categoryKey: appKey,
        extra: { toString: 'x' },
      });
      assert.equal(post.status, 400);
    });

    await test('coluna com id parecido (toStringCol) lê vazio e grava', async () => {
      const { ownExtra } = await import('../lib/itemCatalog');
      const defs = [
        ...baseDefs(),
        def('toStringCol', 'To String', null, 'text'),
      ];
      const ok = await putCat(appKey, { columnDefs: defs });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.equal(ownExtra({ cor: 'a' }, 'toStringCol'), undefined);
      const edit = await putItem(`${MARK}-3`, { extra: { toStringCol: 'v' } });
      assert.equal(edit.status, 200, JSON.stringify(edit.body));
      assert.equal(((await item(`${MARK}-3`))?.extra as Doc).toStringCol, 'v');
    });

    await test('chave órfã com espaços nas pontas no banco é aceita na edição', async () => {
      await models.items.updateOne(
        { slug: `${MARK}-f1` },
        { $set: { 'extra.formatoTabela': ' html-table ' } }
      );
      const edit = await putItem(`${MARK}-f1`, {
        extra: { alcance: '3m', formatoTabela: ' html-table ' },
      });
      assert.equal(edit.status, 200, JSON.stringify(edit.body));
    });

    await test('PUT sem columnDefs segue como antes (legado `columns`)', async () => {
      const res = await putCat(forumKey, { description: `${MARK} texto` });
      assert.equal(res.status, 200);
      assert.equal((await cat(forumKey))?.description, `${MARK} texto`);
      assert.equal((await cat(forumKey))?.columnDefs, undefined);
    });
    await test('papel do formato novo: PUT recusa coluna nova, aceita a já salva', async () => {
      const key = `t98:${MARK}`;
      const withRange = [
        ...baseDefs(),
        def('alcance', 'Alcance', 'range', 'text'),
      ];
      await models.categories.create({
        name: `${MARK} v2`,
        slug: `${MARK}-v2`,
        key,
        topic: 't98',
        kind: 'misc',
        columns: withRange.map((d) => d.label),
        columnDefs: withRange,
        source: { source: 'forum', topic: 't98', post: 1, key },
      });
      // Reenviar as colunas inteiras, inalteradas (o construtor faz isso).
      const same = await putCat(key, { columnDefs: withRange });
      assert.equal(same.status, 200, JSON.stringify(same.body));
      const renamed = await putCat(key, {
        columnDefs: withRange.map((d) =>
          d.id === 'alcance' ? { ...d, label: 'Distância' } : d
        ),
      });
      assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
      // Coluna NOVA com papel do formato novo: 400; a categoria fica igual.
      const savedBefore = (await storedDefs(appKey)).length;
      for (const role of ['range', 'image', 'properties', 'packSize']) {
        const type = role === 'packSize' ? 'number' : 'text';
        const res = await putCat(appKey, {
          columnDefs: [...baseDefs(), def('novo', 'Novo', role, type)],
        });
        assert.equal(res.status, 400, role);
        assert.match(String(res.body.error), /ainda não está disponível/);
      }
      assert.equal((await storedDefs(appKey)).length, savedBefore);
      // Mesmo id, mas papel diferente do salvo: não vale como "já existente".
      const swapped = await putCat(key, {
        columnDefs: withRange.map((d) =>
          d.id === 'cor' ? { ...d, role: 'range' } : d
        ),
      });
      assert.equal(swapped.status, 400);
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
