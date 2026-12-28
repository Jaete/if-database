/**
 * Medals against the REAL database with test data only: titles `zz-medal-*`,
 * forum ids 987650000+, removed before and after. Users live in a temporary
 * collection and cookies are faked, so the real routes are called.
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/medals.db.test.ts`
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

/** The fields the assertions read, across the routes. */
interface IBody {
  medal: { id: string; title: string };
  granted: number;
  holders: unknown[];
  accounts: { forumUserId: number }[];
  account: { name: string };
  owned: string[];
  created: number | boolean;
  grantId: string;
  removedGrants: number;
}

const jar: Record<string, string | undefined> = {};
let FakeUser: Model<Doc>;
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          jar[name] ? { value: jar[name] as string } : undefined,
      }),
    };
  }
  if (/db\/users\/users$/.test(request)) {
    return { __esModule: true, default: FakeUser };
  }
  return originalLoad.call(this, request, ...rest);
};

const ORIGIN = 'https://zz.test';
const BASE = 987650000;
const PREFIX = 'zz-medal-';
const ids = { admin: BASE + 1, narrator: BASE + 2, editor: BASE + 3 };
const VIEWER = BASE + 4;
const PLAYER = BASE + 10;
const SHEET_ONLY = BASE + 11;
const NOBODY = BASE + 12;

async function main() {
  await connectDB();
  const { default: UserSchema } = await import('../db/users/schema');
  FakeUser = mongoose.connection.model(
    'ZzMedalUser',
    UserSchema,
    'zz_test_medal_users'
  ) as unknown as Model<Doc>;

  const { default: Medal } = await import('../db/medals/medals');
  const { default: Grant } = await import('../db/medalGrants/medalGrants');
  const { default: Image } = await import('../db/images/images');
  const { default: Player } = await import('../db/players/players');
  const service = await import('../services/medal.service');
  const { signToken } = await import('../services/auth.service');
  const { signEmbedToken } = await import('../services/forumAuth.service');
  const collection = await import('../app/api/medals/route');
  const one = await import('../app/api/medals/[id]/route');
  const holders = await import('../app/api/medals/[id]/holders/route');
  const accounts = await import('../app/api/medals/accounts/route');
  const importing = await import('../app/api/medals/import/route');
  const publicRoute = await import('../app/api/embed/medals/route');
  const picker = await import('../app/api/embed/medals/[forumUserId]/route');
  const { NextRequest } = await import('next/server');

  await Promise.all([Medal.init(), Grant.init()]);

  const cleanup = async () => {
    const mine = await Medal.find({ title: new RegExp(`^${PREFIX}`) })
      .select('_id')
      .lean();
    await Grant.deleteMany({
      $or: [
        { medalId: { $in: mine.map((m) => m._id) } },
        { forumUserId: { $gte: BASE, $lt: BASE + 100 } },
      ],
    });
    await Medal.deleteMany({ _id: { $in: mine.map((m) => m._id) } });
    await Player.collection.deleteMany({ name: new RegExp(`^${PREFIX}`) });
    await Image.deleteMany({ uploadedBy: `${PREFIX}test` });
    await FakeUser.deleteMany({});
  };
  await cleanup();

  const roleName = (role: string) => `${PREFIX}${role}`;
  await FakeUser.create([
    ...Object.entries({ ...ids, viewer: VIEWER }).map(([role, id]) => ({
      username: roleName(role),
      role,
      forumUserId: id,
      password: 'x:y',
    })),
    { username: `${PREFIX}jogadora`, role: 'viewer', forumUserId: PLAYER },
  ]);
  await Player.collection.insertOne({
    name: `${PREFIX}Personagem Solto`,
    ownerForumUserId: SHEET_ONLY,
    status: 'approved',
    updatedAt: new Date(),
  });

  const image = async () =>
    `/api/images/${String(
      (
        await Image.create({
          data: Buffer.from('x'),
          contentType: 'image/webp',
          width: 1,
          height: 1,
          bytes: 1,
          uploadedBy: `${PREFIX}test`,
        })
      )._id
    )}`;
  const icon = await image();

  type Role = 'admin' | 'narrator' | 'editor' | 'viewer';
  const forumIdOf = (role: Role) => (role === 'viewer' ? VIEWER : ids[role]);
  const login = (role: Role | null) => {
    delete jar.session;
    delete jar.embed_session;
    if (!role) return;
    jar.session = signToken({
      username: roleName(role),
      // A stale role in the token must not matter.
      role: 'admin',
      provider: 'local',
      via: 'password',
    });
    jar.embed_session = signEmbedToken({
      username: roleName(role),
      forumUserId: forumIdOf(role),
    });
  };

  const req = (
    path: string,
    method = 'GET',
    body?: unknown,
    origin: string | null = ORIGIN
  ) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    return new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: {
        ...(origin ? { origin } : {}),
        ...(text ? { 'content-type': 'application/json' } : {}),
      },
      body: text,
    });
  };
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const pctx = (id: number) => ({
    params: Promise.resolve({ forumUserId: String(id) }),
  });
  // The bodies differ per route.
  const json = async <T = IBody>(res: Response) => (await res.json()) as T;
  const input = (title: string, over: Doc = {}) => ({
    title: PREFIX + title,
    description: 'descrição',
    icon,
    ...over,
  });
  const create = async (title: string) => {
    login('narrator');
    const res = await collection.POST(req('/api/medals', 'POST', input(title)));
    assert.equal(res.status, 201);
    return (await json(res)).medal;
  };

  const first = await create('primeira');
  const second = await create('segunda');

  await test('anônimo, viewer e editor são recusados em tudo', async () => {
    for (const role of [null, 'viewer', 'editor'] as const) {
      login(role);
      const expected = role ? 403 : 401;
      const calls = [
        collection.GET(req('/api/medals')),
        collection.POST(req('/api/medals', 'POST', input('x'))),
        one.PUT(req('/api/medals/x', 'PUT', input('x')), ctx(first.id)),
        one.DELETE(req('/api/medals/x', 'DELETE'), ctx(first.id)),
        holders.GET(req('/h'), ctx(first.id)),
        holders.POST(
          req('/h', 'POST', { forumUserIds: [PLAYER] }),
          ctx(first.id)
        ),
        holders.DELETE(
          req('/h', 'DELETE', { forumUserId: PLAYER }),
          ctx(first.id)
        ),
        accounts.GET(req('/api/medals/accounts?q=zz')),
        importing.POST(
          req('/api/medals/import', 'POST', {
            items: [{ title: `${PREFIX}z`, description: 'd' }],
          })
        ),
        picker.GET(req('/p'), pctx(PLAYER)),
        picker.POST(req('/p', 'POST', { medalId: first.id }), pctx(PLAYER)),
        picker.DELETE(
          req('/p', 'DELETE', { medalId: first.id, grantId: first.id }),
          pctx(PLAYER)
        ),
      ];
      const statuses = (await Promise.all(calls)).map((r) => r.status);
      assert.deepEqual(
        statuses,
        statuses.map(() => expected),
        String(role)
      );
    }
    assert.equal(await Grant.countDocuments({ forumUserId: PLAYER }), 0);
  });

  await test('admin e narrador entram; escrita de outra origem não', async () => {
    for (const role of ['admin', 'narrator'] as const) {
      login(role);
      assert.equal((await collection.GET(req('/api/medals'))).status, 200);
      assert.equal((await picker.GET(req('/p'), pctx(PLAYER))).status, 200);
    }
    for (const origin of [null, 'https://evil.test']) {
      const a = await collection.POST(
        req('/api/medals', 'POST', input('csrf'), origin)
      );
      const b = await picker.POST(
        req('/p', 'POST', { medalId: first.id }, origin),
        pctx(PLAYER)
      );
      assert.deepEqual([a.status, b.status], [403, 403]);
    }
  });

  await test('validação: campos, limites e URL do ícone', async () => {
    login('admin');
    const bad: Doc[] = [
      { title: '' },
      { title: 'x'.repeat(61) },
      { description: '' },
      { description: 'x'.repeat(201) },
      { icon: '' },
      { icon: 'https://exemplo.com.br/a.png' },
      { icon: '/medals/default.svg' },
      { icon: '/api/images/000000000000000000000000' },
      { icon: 'javascript:alert(1)' },
    ];
    for (const over of bad) {
      const res = await collection.POST(
        req('/api/medals', 'POST', { ...input('ruim'), ...over })
      );
      assert.equal(res.status, 400, JSON.stringify(over));
    }
  });

  await test('conceder duas vezes não muda a data', async () => {
    login('narrator');
    const grant = () =>
      holders.POST(
        req('/h', 'POST', { forumUserIds: [PLAYER, SHEET_ONLY, NOBODY] }),
        ctx(first.id)
      );
    assert.equal((await json(await grant())).granted, 3);
    const before = await Grant.findOne({ forumUserId: PLAYER }).lean();
    const again = await json(await grant());
    assert.equal(again.granted, 0);
    assert.equal(again.holders.length, 3);
    const after = await Grant.findOne({ forumUserId: PLAYER }).lean();
    assert.equal(+after!.grantedAt, +before!.grantedAt);
    assert.equal(before!.grantedBy, roleName('narrator'));
  });

  await test('busca acha conta pelo nome e por personagem', async () => {
    login('admin');
    const res = await accounts.GET(req(`/api/medals/accounts?q=${PREFIX}`));
    const found = (await json(res)).accounts;
    const got = found.map((a) => a.forumUserId);
    assert.ok(got.includes(PLAYER) && got.includes(SHEET_ONLY));
  });

  await test('rota pública: recentes primeiro, sem medalha omitida, ícone absoluto', async () => {
    login('narrator');
    await holders.POST(
      req('/h', 'POST', { forumUserIds: [PLAYER] }),
      ctx(second.id)
    );
    login(null);
    const res = await publicRoute.GET(
      req(`/api/embed/medals?ids=${PLAYER},${VIEWER},abc`)
    );
    const body = await json<Record<string, Record<string, string>[]>>(res);
    assert.deepEqual(Object.keys(body), [String(PLAYER)]);
    assert.deepEqual(
      body[PLAYER].map((m) => m.id),
      [second.id, first.id]
    );
    assert.deepEqual(Object.keys(body[PLAYER][0]).sort(), [
      'description',
      'icon',
      'id',
      'title',
    ]);
    assert.equal(body[PLAYER][0].icon, `${ORIGIN}${icon}`);
  });

  await test('seletor: concede, repete sem criar e desfaz só a própria concessão', async () => {
    login('narrator');
    const give = async () =>
      json(
        await picker.POST(
          req('/p', 'POST', { medalId: first.id }),
          pctx(VIEWER)
        )
      );
    const made = await give();
    assert.equal(made.created, true);
    assert.equal((await give()).created, false);
    const undo = (body: Doc) =>
      picker.DELETE(req('/p', 'DELETE', body), pctx(VIEWER));
    assert.equal((await undo({ medalId: first.id })).status, 400);
    // Taken back and granted again by someone else: the old undo fails.
    await Grant.deleteMany({ forumUserId: VIEWER });
    await give();
    const stale = await undo({ medalId: first.id, grantId: made.grantId });
    assert.equal(stale.status, 404);
    assert.equal(await Grant.countDocuments({ forumUserId: VIEWER }), 1);
    const grant = await Grant.findOne({ forumUserId: VIEWER }).lean();
    const done = await undo({
      medalId: first.id,
      grantId: String(grant!._id),
    });
    assert.deepEqual(await json(done), { medals: [] });
    const data = await json(await picker.GET(req('/p'), pctx(PLAYER)));
    assert.equal(data.account.name, `${PREFIX}jogadora`);
    assert.ok(data.owned.includes(first.id));
  });

  await test('excluir remove as concessões e o ícone órfão', async () => {
    login('admin');
    const temp = await image();
    const res = await collection.POST(
      req('/api/medals', 'POST', input('temporaria', { icon: temp }))
    );
    const { medal } = await json(res);
    await holders.POST(
      req('/h', 'POST', { forumUserIds: [PLAYER] }),
      ctx(medal.id)
    );
    const gone = await json(
      await one.DELETE(req('/m', 'DELETE'), ctx(medal.id))
    );
    assert.equal(gone.removedGrants, 1);
    assert.equal(await Grant.countDocuments({ medalId: medal.id }), 0);
    assert.equal(await Image.countDocuments({ _id: temp.split('/').pop() }), 0);
  });

  await test('conceder enquanto excluem: 404 e nenhuma concessão órfã', async () => {
    const upsert = Grant.updateOne;
    for (const route of ['cms', 'seletor'] as const) {
      const medal = await create(`corrida-${route}`);
      // The deletion lands between the lookup and the write of the grant.
      Grant.updateOne = ((...args: Parameters<typeof upsert>) =>
        (async () => {
          await Medal.deleteOne({ _id: medal.id });
          return upsert.apply(Grant, args);
        })()) as unknown as typeof upsert;
      try {
        const res =
          route === 'cms'
            ? await holders.POST(
                req('/h', 'POST', { forumUserIds: [PLAYER] }),
                ctx(medal.id)
              )
            : await picker.POST(
                req('/p', 'POST', { medalId: medal.id }),
                pctx(PLAYER)
              );
        assert.equal(res.status, 404, route);
      } finally {
        Grant.updateOne = upsert;
      }
      assert.equal(await Grant.countDocuments({ medalId: medal.id }), 0, route);
    }
  });

  await test('editar mantém o ícone padrão; criar ou voltar a ele, não', async () => {
    const made = await Medal.create({
      title: `${PREFIX}sem-icone`,
      description: 'd',
      icon: '/medals/default.svg',
      createdBy: `${PREFIX}test`,
    });
    login('admin');
    const fixed = await one.PUT(
      req(
        '/m',
        'PUT',
        input('com titulo certo', { icon: '/medals/default.svg' })
      ),
      ctx(String(made._id))
    );
    assert.equal(fixed.status, 200);
    assert.equal((await json(fixed)).medal.title, `${PREFIX}com titulo certo`);
    for (const [id, value] of [
      [String(made._id), ''],
      [first.id, '/medals/default.svg'],
    ]) {
      const res = await one.PUT(
        req('/m', 'PUT', input('x', { icon: value })),
        ctx(id)
      );
      assert.equal(res.status, 400, value);
    }
  });

  const send = async (body: Doc) => {
    login('narrator');
    return importing.POST(req('/api/medals/import', 'POST', body));
  };
  const lote = [
    { title: `${PREFIX}PRIMEIRA`, description: 'nova descrição' },
    { title: `${PREFIX}importada`, description: 'd' },
    { title: `${PREFIX}IMPORTADA`, description: 'repetida' },
    { title: `${PREFIX}${'x'.repeat(80)}`, description: 'd' },
    {
      title: `${PREFIX}com-link`,
      description: 'd',
      icon: 'https://exemplo.com.br/a.png',
    },
    { title: `${PREFIX}ruim`, description: 'd', icon: 'javascript:1' },
  ];
  const counts = (r: object) => {
    const n = r as Record<string, number>;
    return [n.created, n.updated, n.ignored, n.invalid];
  };

  await test('importação: lote misto e reenvio sem duplicar', async () => {
    assert.deepEqual(
      counts(await json(await send({ items: lote }))),
      [2, 0, 2, 2]
    );
    const [a, b] = await Promise.all([
      send({ items: lote }),
      send({ items: lote }),
    ]);
    assert.deepEqual(counts(await json(a)), [0, 0, 4, 2]);
    assert.deepEqual(counts(await json(b)), [0, 0, 4, 2]);
    assert.equal(
      await Medal.countDocuments({ title: `${PREFIX}importada` }),
      1
    );
    const made = await Medal.findOne({ title: `${PREFIX}importada` }).lean();
    assert.equal(made!.icon, '/medals/default.svg');
  });

  await test('importação: atualizar preserva id, ícone e concessões', async () => {
    const before = await Grant.countDocuments({ medalId: first.id });
    const res = await json(
      await send({ items: lote.slice(0, 1), updateExisting: true })
    );
    assert.deepEqual(counts(res), [0, 1, 0, 0]);
    const medal = await Medal.findById(first.id).lean();
    assert.equal(medal!.title, first.title);
    assert.equal(medal!.description, 'nova descrição');
    assert.equal(medal!.icon, icon);
    assert.equal(await Grant.countDocuments({ medalId: first.id }), before);
  });

  await test('importação: quantidade e tamanho têm teto', async () => {
    const many = Array.from({ length: 201 }, (_, i) => ({
      title: `${PREFIX}m${i}`,
      description: 'd',
    }));
    assert.equal((await send({ items: many })).status, 400);
    assert.equal((await send({ items: ['x'.repeat(300 * 1024)] })).status, 413);
    assert.equal((await send({ items: [] })).status, 400);
  });

  await test('a role vem do banco a cada pedido', async () => {
    await FakeUser.updateOne({ forumUserId: ids.narrator }, { role: 'viewer' });
    login('narrator');
    assert.equal((await collection.GET(req('/api/medals'))).status, 403);
    await assert.rejects(service.listMedals({ username: 'x', role: 'editor' }));
  });

  await cleanup();
  await FakeUser.collection.drop().catch(() => {});
  console.log(`${passed} testes ok`);
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await disconnectDB();
});
