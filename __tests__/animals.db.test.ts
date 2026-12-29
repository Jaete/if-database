/**
 * Animals and companions against the REAL database with invented data only:
 * `zz-animal-*` slugs and users, forum ids 987650000+, removed before and
 * after. Same scheme as `summons.db.test.ts`.
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/animals.db.test.ts`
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

const PREFIX = 'zz-animal-';
const MINE = new RegExp(`^${PREFIX}`);
const BASE = 987650000;
const forumIds = { admin: BASE + 1, viewer: BASE + 2 };
type Role = keyof typeof forumIds;

// The bodies differ per route; only the fields the assertions read.
interface IBody {
  _id: string;
  slug: string;
  name: string;
  error: string;
  errors: { path: string }[];
  categories?: string[];
  forms: { id: string; name: string; monster?: { id: string } }[];
  monsters?: Record<string, { slug: string; sheet: Doc }>;
  formId: string;
  playerFormId?: string;
  category?: string;
  training?: string;
  raising?: string;
  caretaker?: string;
  notes?: string;
  image?: string;
  summon: IBody;
}

async function main() {
  await connectDB();
  const { default: UserSchema } = await import('../db/users/schema');
  const USERS = 'zz_test_animal_users';
  FakeUser = mongoose.connection.model(
    'ZzAnimalUser',
    UserSchema,
    USERS
  ) as unknown as Model<Doc>;

  const { default: Summon } = await import('../db/summons/summons');
  const { default: Link } = await import('../db/playerSummons/playerSummons');
  const { default: Player } = await import('../db/players/players');
  const { default: Monster } = await import('../db/monsters/monsters');
  const { signToken } = await import('../services/auth.service');
  const { getHomeSummary } = await import('../services/home.service');
  const summons = await import('../app/api/summons/route');
  const summon = await import('../app/api/summons/[slug]/route');
  const animals = await import('../app/api/animals/route');
  const animal = await import('../app/api/animals/[slug]/route');
  const links = await import('../app/api/players/[slug]/summons/route');
  const linkRoute =
    await import('../app/api/players/[slug]/summons/[id]/route');

  await Promise.all([Summon.init(), Link.init()]);

  const sheetIds: mongoose.Types.ObjectId[] = [];
  const cleanup = async () => {
    const players = await Player.collection
      .find({ slug: MINE }, { projection: { _id: 1 } })
      .toArray();
    const species = await Summon.collection
      .find({ slug: MINE }, { projection: { _id: 1 } })
      .toArray();
    await Link.collection.deleteMany({
      $or: [
        {
          playerId: { $in: [...sheetIds, ...players.map((p) => p._id)] },
        },
        { summonId: { $in: species.map((s) => s._id) } },
      ],
    });
    await Summon.collection.deleteMany({ slug: MINE });
    await Player.collection.deleteMany({ slug: MINE });
    await Monster.collection.deleteMany({ slug: MINE });
    await FakeUser.collection.deleteMany({ username: MINE });
  };
  await cleanup();

  await FakeUser.create(
    Object.entries(forumIds).map(([role, forumUserId]) => ({
      username: `${PREFIX}${role}`,
      role,
      forumUserId,
      password: 'x:y',
    }))
  );
  const slug = `${PREFIX}ficha`;
  const { insertedId } = await Player.collection.insertOne({
    slug,
    name: slug,
    ownerForumUserId: forumIds.viewer,
    status: 'approved',
    updatedAt: new Date(),
  });
  sheetIds.push(insertedId);

  const monster = async (key: string, hp: number) =>
    String(
      (
        await Monster.collection.insertOne({
          slug: `${PREFIX}${key}`,
          name: `${PREFIX}${key}`,
          combat: { hp: { value: hp } },
        })
      ).insertedId
    );
  const open = await monster('bicho', 11);
  const secret = await monster('segredo', 99);

  const login = (role: Role | null) => {
    delete jar.session;
    if (!role) return;
    jar.session = signToken({
      username: `${PREFIX}${role}`,
      role: 'admin',
      provider: 'local',
      via: 'password',
    });
  };

  const req = (method = 'GET', body?: unknown) =>
    new Request('https://zz.test/api', {
      method,
      ...(body === undefined
        ? {}
        : {
            body: JSON.stringify(body),
            headers: { 'content-type': 'application/json' },
          }),
    });
  const ctx = (s: string) => ({ params: Promise.resolve({ slug: s }) });
  /** `body` over the version stored now, as a screen just reloaded sends. */
  const latest = async (of: string, body: Doc) => ({
    ...body,
    updatedAt: (await Summon.findOne({ slug: of }).lean())?.updatedAt,
  });
  const lctx = (id: string) => ({ params: Promise.resolve({ slug, id }) });
  const read = async <T = IBody>(res: Response, status = 200) => {
    const body = (await res.json()) as T;
    assert.equal(res.status, status, JSON.stringify(body));
    return body;
  };
  const mine = async (route: typeof animals) =>
    (await read<IBody[]>(await route.GET())).filter((s) =>
      s.slug.startsWith(PREFIX)
    );
  const listLinks = async () =>
    read<IBody[]>(await links.GET(req(), ctx(slug)));
  const link = async (body: unknown, status = 201) =>
    read(await links.POST(req('POST', body), ctx(slug)), status);
  const patch = async (id: string, body: unknown, status = 200) =>
    read(await linkRoute.PATCH(req('PATCH', body), lctx(id)), status);
  const unlink = async (id: string) =>
    read(await linkRoute.DELETE(req('DELETE'), lctx(id)));
  const counts = async (role: string) =>
    (await getHomeSummary({ username: `${PREFIX}home`, role })).counts;

  const HIDDEN = 'Zzumbrosa';
  const input = (key: string, over: Doc = {}) => ({
    name: `${PREFIX}${key}`,
    status: 'published',
    powers: [],
    levels: [],
    forms: [
      {
        id: 'bebe',
        name: 'Filhote',
        sheet: {},
        monster: { id: open, useSheet: true },
      },
      {
        id: 'oculta',
        name: HIDDEN,
        sheet: {},
        hidden: true,
        staffNotes: 'anotação da staff',
        monster: { id: secret, useSheet: true },
      },
    ],
    drops: [{ id: 'd1', name: 'Pena sombria', formIds: ['oculta'] }],
    ...over,
  });

  let both: IBody;
  let linked: IBody;
  const bothSlug = `${PREFIX}duplo`;

  try {
    const staffBefore = (login('admin'), await counts('admin'));

    await test('cada catálogo lista a sua categoria', async () => {
      login('admin');
      const only = await read(
        await animals.POST(req('POST', input('bicho-de-casa')))
      );
      assert.deepEqual(only.categories, ['animal']);
      const plain = await read(
        await summons.POST(req('POST', input('invocado')))
      );
      assert.equal(plain.categories, undefined);
      both = await read(
        await animals.POST(
          req('POST', input('duplo', { categories: ['summon', 'animal'] }))
        )
      );
      const slugs = async (route: typeof animals) =>
        (await mine(route)).map((s) => s.slug).sort();
      assert.deepEqual(await slugs(animals), [only.slug, bothSlug]);
      assert.deepEqual(await slugs(summons), [bothSlug, plain.slug]);
      await read(await summon.GET(req(), ctx(only.slug)), 404);
      await read(await animal.GET(req(), ctx(plain.slug)), 404);
      await read(await animal.DELETE(req('DELETE'), ctx(plain.slug)), 404);
      await read(
        await animals.POST(req('POST', input('x', { categories: ['summon'] }))),
        400
      );
      const after = await counts('admin');
      assert.equal(after['/animals'] - staffBefore['/animals'], 2);
      assert.equal(after['/summons'] - staffBefore['/summons'], 2);
    });

    await test('409: nome já usado no outro catálogo orienta a marcar', async () => {
      login('admin');
      const fromSummons = await read(
        await summons.POST(req('POST', input('bicho-de-casa'))),
        409
      );
      assert.match(fromSummons.error, /marque também a categoria Invocações/);
      const fromAnimals = await read(
        await animals.POST(req('POST', input('invocado'))),
        409
      );
      assert.match(fromAnimals.error, /categoria Animais e Companheiros/);
      const same = await read(
        await animals.POST(req('POST', input('duplo'))),
        409
      );
      assert.match(same.error, /Use outro nome/);
    });

    await test('staff recebe as fichas do Bestiário; reenviar funciona', async () => {
      login('admin');
      const current = await read(await animal.GET(req(), ctx(bothSlug)));
      assert.deepEqual(Object.keys(current.monsters!), ['bebe', 'oculta']);
      assert.deepEqual(current.monsters!.bebe.sheet.hp, { formula: '11' });
      const body = { ...current } as unknown as Doc;
      delete body.categories;
      const saved = await read(
        await animal.PUT(req('PUT', body), ctx(bothSlug))
      );
      assert.deepEqual(saved.categories, ['summon', 'animal']);
      const raw = await Summon.collection.findOne({ slug: bothSlug });
      assert.ok(!('monsters' in raw!));
      await read(
        await animal.PUT(
          req('PUT', await latest(bothSlug, { ...current, categories: [] })),
          ctx(bothSlug)
        ),
        400
      );
    });

    await test('409: aba antiga não revela uma forma ocultada depois', async () => {
      login('admin');
      for (const route of [animal, summon]) {
        const before = await read(await route.GET(req(), ctx(bothSlug)));
        // Another tab reveals, and the old one is opened on that version.
        const forms = before.forms as unknown as Doc[];
        const shown = forms.map((f) =>
          f.id === 'oculta' ? { ...f, hidden: false } : f
        );
        const old = await read(
          await route.PUT(
            req('PUT', { ...before, forms: shown }),
            ctx(bothSlug)
          )
        );
        const hidden = await read(
          await route.PUT(req('PUT', { ...old, forms }), ctx(bothSlug))
        );
        for (const stale of [old, { ...old, updatedAt: undefined }]) {
          const refused = await read(
            await route.PUT(req('PUT', stale), ctx(bothSlug)),
            409
          );
          assert.match(refused.error, /Nada foi salvo/);
        }
        const raw = await Summon.collection.findOne({ slug: bothSlug });
        assert.equal(raw!.forms[1].hidden, true);
        // Two saves of the same version at once: only one goes in.
        const both = await Promise.all(
          [0, 1].map(async () => route.PUT(req('PUT', hidden), ctx(bothSlug)))
        );
        assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
      }
    });

    await test('vínculo: categoria do uso, campos novos e limites', async () => {
      login('admin');
      const only = (await mine(animals)).find((s) => s.slug !== bothSlug)!;
      // Absent is 'summon', which an animal-only species is not.
      await link({ summonId: only._id }, 400);
      await link({ summonId: both._id, category: 'outra' }, 400);
      await link({ summonId: both._id, caretaker: 'x'.repeat(121) }, 400);
      linked = await link({
        summonId: both._id,
        formId: 'oculta',
        category: 'animal',
        training: 'Sela',
        raising: 'Criado no estábulo',
        caretaker: 'Fazenda de teste',
        notes: 'só staff',
        image: 'https://example.com/a.png',
      });
      assert.equal(linked.category, 'animal');
      assert.equal(linked.caretaker, 'Fazenda de teste');
      const changed = await patch(linked._id, { training: 'Montaria' });
      assert.equal(changed.training, 'Montaria');
      assert.equal(changed.raising, 'Criado no estábulo');
    });

    await test('forma oculta ausente do JSON do jogador', async () => {
      for (const role of [null, 'viewer'] as const) {
        login(role);
        const list = await mine(animals);
        const item = await read(await animal.GET(req(), ctx(bothSlug)));
        const seen = await listLinks();
        for (const [name, body] of Object.entries({ list, item, seen })) {
          const text = JSON.stringify(body);
          for (const leak of [
            HIDDEN,
            '"oculta"',
            'Pena sombria',
            secret,
            `${PREFIX}segredo`,
            'anotação da staff',
            'só staff',
          ]) {
            assert.ok(!text.includes(leak), `${name}: ${leak}`);
          }
        }
        assert.deepEqual(Object.keys(item.monsters!), ['bebe']);
        const [one] = seen;
        assert.equal(one.formId, 'bebe');
        assert.equal(one.image, undefined);
        assert.equal(one.caretaker, 'Fazenda de teste');
        assert.equal(one.training, 'Montaria');
        assert.equal(one.raising, 'Criado no estábulo');
      }
      login('admin');
      const [one] = await listLinks();
      assert.deepEqual([one.formId, one.playerFormId], ['oculta', 'bebe']);
      assert.deepEqual(Object.keys(one.summon.monsters!), ['bebe', 'oculta']);
    });

    await test('monstro excluído: a referência fica, a ficha não vem', async () => {
      await Monster.collection.deleteOne({ slug: `${PREFIX}segredo` });
      login('admin');
      const current = await read(await animal.GET(req(), ctx(bothSlug)));
      assert.deepEqual(Object.keys(current.monsters!), ['bebe']);
      assert.equal(current.forms[1].monster?.id, secret);
      assert.equal((await listLinks()).length, 1);
    });

    await test('409: desmarcar uso com vínculo, forma e espécie', async () => {
      login('admin');
      const current = await read(await animal.GET(req(), ctx(bothSlug)));
      const save = async (over: Doc, status = 200, route = animal) =>
        read(
          await route.PUT(
            req('PUT', await latest(bothSlug, { ...current, ...over })),
            ctx(bothSlug)
          ),
          status
        );
      for (const route of [animal, summon]) {
        const refused = await save({ categories: ['summon'] }, 409, route);
        assert.match(refused.error, /desmarcar Animais e Companheiros: 1/);
      }
      await save({ forms: [current.forms[0]], drops: [] }, 409);
      await read(await summon.DELETE(req('DELETE'), ctx(bothSlug)), 409);
      await patch(linked._id, { category: '' });
      const other = await save({ categories: ['animal'] }, 409);
      assert.match(other.error, /desmarcar Invocações/);
      await patch(linked._id, { category: 'animal' });
      // The unused use goes away and the data stays.
      const saved = await save({ categories: ['animal'] });
      assert.deepEqual(saved.categories, ['animal']);
      await patch(linked._id, { category: 'summon' }, 400);
      await patch(linked._id, { category: null }, 400);
      await unlink(linked._id);
    });
  } finally {
    await cleanup();
    const left =
      (await Summon.countDocuments({ slug: MINE })) +
      (await Player.countDocuments({ slug: MINE })) +
      (await Monster.countDocuments({ slug: MINE })) +
      (await Link.countDocuments({ playerId: { $in: sheetIds } }));
    console.log(`Registros de teste restantes: ${left}`);
    await mongoose.connection.db?.dropCollection(USERS);
  }

  console.log(`\n${passed} testes passaram`);
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
