/**
 * GET /api/embed/shop/buyer against the REAL database, only with `zz-buyer-*`
 * sheets (deleted before and after). Users live in a temporary collection and
 * the session is faked (cookies). Run with
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/shopBuyer.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import Module from 'node:module';
import mongoose, { Types, type Model } from 'mongoose';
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

const ORIGIN = 'https://zz.test';
const BASE = 987660000;

async function main() {
  await connectDB();
  const { default: UserSchema } = await import('../db/users/schema');
  FakeUser = mongoose.connection.model(
    'ZzBuyerUser',
    UserSchema,
    'zz_test_buyer_users'
  ) as unknown as Model<Doc>;

  const { default: Player } = await import('../db/players/players');
  const { signEmbedToken } = await import('../services/forumAuth.service');
  const { getShopBuyer } = await import('../services/shopBuyer.service');
  const { NextRequest } = await import('next/server');
  const route = await import('../app/api/embed/shop/buyer/route');

  const cleanup = async () => {
    await Player.deleteMany({ slug: /^zz-buyer-/ });
    await FakeUser.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void cleanup().finally(() => process.exit(130)));
  }

  let n = 0;
  const account = async () => {
    n += 1;
    await FakeUser.create({
      username: `zz-buyer-${n}`,
      forumUserId: BASE + n,
      role: 'viewer',
      provider: 'local',
      password: 'x:00',
    });
    return BASE + n;
  };
  let sheets = 0;
  const sheet = async (owner: number | undefined, extra: Doc = {}) => {
    sheets += 1;
    const p = await Player.create({
      slug: `zz-buyer-${Date.now()}-${sheets}`,
      name: `Teste ${sheets}`,
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      level: 1,
      experience: { current: 0, nextLevel: 0 },
      ...(owner ? { ownerForumUserId: owner } : {}),
      status: 'approved',
      location: 'Torre Amarela',
      equipment: { gil: 100 },
      ...extra,
    });
    return String((p as unknown as { _id: Types.ObjectId })._id);
  };
  const as = (forumUserId: number | null) => {
    jar.embed_session = forumUserId
      ? signEmbedToken({
          username: `zz-buyer-${forumUserId - BASE}`,
          forumUserId,
        })
      : undefined;
  };
  const get = async (expect?: number | string) => {
    const res = await route.GET(
      new NextRequest(
        `${ORIGIN}/api/embed/shop/buyer${expect === undefined ? '' : `?expect=${expect}`}`
      )
    );
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    return { status: res.status, body: await res.json() };
  };

  try {
    await cleanup();

    await test('no session, other account, missing expect', async () => {
      const me = await account();
      await sheet(me);
      as(null);
      assert.equal((await get(me)).status, 401);
      as(me);
      for (const expect of [undefined, me + 1, 'x', 0]) {
        const res = await get(expect);
        assert.equal(res.status, 409);
        assert.equal(res.body.code, 'other-account');
        assert.equal(res.body.id, undefined);
      }
    });

    await test('one sheet: id, gil, location, inventory', async () => {
      const me = await account();
      const itemId = String(new Types.ObjectId());
      const id = await sheet(me, {
        equipment: {
          gil: 70,
          inventory: [{ itemId, snapshot: { name: 'zz' }, qty: 2 }],
        },
      });
      await sheet(me, { status: 'draft' });
      as(me);
      const { status, body } = await get(me);
      assert.equal(status, 200);
      assert.deepEqual(
        [body.id, body.gil, body.location, body.canBuy, body.reason],
        [id, 70, 'Torre Amarela', true, null]
      );
      assert.equal(body.inventory[0].qty, 2);
      assert.ok(body.name);
    });

    await test('old sheet without status, away from the shop', async () => {
      const me = await account();
      const id = await sheet(me, { location: 'Estrada' });
      await Player.collection.updateOne(
        { _id: new Types.ObjectId(id) },
        { $unset: { status: '' } }
      );
      as(me);
      const { body } = await get(me);
      assert.deepEqual(
        [body.id, body.canBuy, body.reason],
        [id, false, 'not-in-shop']
      );
    });

    await test('no sheet and more than one sheet', async () => {
      const none = await account();
      await sheet(none, { status: 'submitted' });
      as(none);
      assert.deepEqual((await get(none)).body, {
        id: null,
        name: null,
        gil: null,
        location: null,
        inventory: null,
        canBuy: false,
        reason: 'no-sheet',
      });
      const two = await account();
      await sheet(two);
      await sheet(two);
      as(two);
      const { body } = await get(two);
      assert.deepEqual([body.id, body.reason], [null, 'many-sheets']);
    });

    await test('an undefined owner never reaches the query', async () => {
      await sheet(undefined);
      for (const bad of [undefined, 0, NaN]) {
        const res = await getShopBuyer(bad as number);
        assert.deepEqual([res.id, res.reason], [null, 'no-sheet']);
      }
    });
  } finally {
    await cleanup();
    await FakeUser.collection.drop().catch(() => {});
    await disconnectDB();
  }
  console.log(`\n${passed} passed`);
}

void main();
