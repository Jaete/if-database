/**
 * Compra na loja e localização contra o banco REAL, só com fichas e itens
 * `zz-purchase-*` (apagados antes e depois). Usuários ficam numa coleção
 * temporária e a sessão é simulada (cookies falsos), para chamar as rotas de
 * verdade. Roda com
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/sheetPurchase.db.test.ts`.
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
const BASE = 987650000;

async function main() {
  await connectDB();
  const { default: UserSchema } = await import('../db/users/schema');
  FakeUser = mongoose.connection.model(
    'ZzPurchaseUser',
    UserSchema,
    'zz_test_purchase_users'
  ) as unknown as Model<Doc>;

  const { default: Player } = await import('../db/players/players');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Item } = await import('../db/items/items');
  const { default: SheetAudit } = await import('../db/sheetAudit/sheetAudits');
  const { purchaseItems } = await import('../services/sheetPurchase.service');
  const { staffEditSheet } = await import('../services/sheetEdit');
  const { getHistory } = await import('../services/levelUp.service');
  const { signEmbedToken } = await import('../services/forumAuth.service');
  const { signToken } = await import('../services/auth.service');
  const { readInventory } = await import('../lib/sheetItems');
  const { NextRequest } = await import('next/server');
  const purchaseRoute =
    await import('../app/api/embed/players/[id]/purchase/route');
  const embedRoute = await import('../app/api/embed/players/[id]/route');
  const draftRoute = await import('../app/api/embed/players/[id]/draft/route');
  const appRoute = await import('../app/api/players/[slug]/route');

  const itemIds: Types.ObjectId[] = [];
  const cleanup = async () => {
    const sheets = await Player.find({ slug: /^zz-purchase-/ })
      .select('_id')
      .lean();
    const ids = sheets.map((p) => p._id);
    await Event.deleteMany({ playerId: { $in: ids } });
    await SheetAudit.deleteMany({ playerId: { $in: ids } });
    await Player.deleteMany({ slug: /^zz-purchase-/ });
    await Item.collection.deleteMany({ slug: /^zz-purchase-/ });
    await FakeUser.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void cleanup().finally(() => process.exit(130)));
  }

  const template = (await Item.collection.findOne({ kind: 'misc' }))!;
  const item = async (extra: Doc) => {
    const _id = new Types.ObjectId();
    const slug = `zz-purchase-${String(_id)}`;
    await Item.collection.insertOne({
      ...template,
      _id,
      name: `zz item ${String(_id).slice(-4)}`,
      slug,
      source: { source: 'app', topic: 'app', post: null, key: slug },
      offShop: false,
      price: 100,
      packSize: null,
      effects: [],
      ...extra,
    });
    itemIds.push(_id);
    return String(_id);
  };

  let n = 0;
  const sheet = async (extra: Doc = {}) => {
    n += 1;
    const p = await Player.create({
      slug: `zz-purchase-${Date.now()}-${n}`,
      name: `Teste ${n}`,
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      level: 1,
      experience: { current: 0, nextLevel: 0 },
      ownerForumUserId: BASE + n,
      ownerUsername: `zz-dono-${n}`,
      status: 'approved',
      location: 'Torre Amarela',
      equipment: { gil: 100 },
      ...extra,
    });
    const id = String((p as unknown as { _id: Types.ObjectId })._id);
    const slug = (p as unknown as { slug: string }).slug;
    return { id, slug, n, owner: BASE + n };
  };
  type Sheet = Awaited<ReturnType<typeof sheet>>;
  const read = (id: string) =>
    Player.findById(id).lean<{
      location?: string;
      updatedAt: Date;
      equipment?: { gil?: number; inventory?: unknown };
    }>();
  const events = (id: string) =>
    Event.find({ playerId: id, kind: 'purchase' }).lean();

  const buyer = (s: Sheet) => ({
    username: `zz-dono-${s.n}`,
    forumUserId: s.owner,
  });
  let req = 0;
  const order = (itemId: string, total = 100, packs = 1) => ({
    requestId: `zz-request-${Date.now()}-${(req += 1)}`,
    items: [{ itemId, packs }],
    expectedTotal: total,
  });
  const fails = (promise: Promise<unknown>, code: string) =>
    assert.rejects(promise, (e: { code?: string }) => {
      assert.equal(e.code, code);
      return true;
    });
  const untouched = async (s: Sheet, gil = 100) => {
    const doc = await read(s.id);
    assert.equal(doc!.equipment!.gil, gil);
    assert.equal(readInventory(doc!.equipment!.inventory).length, 0);
    assert.equal((await events(s.id)).length, 0);
  };

  const user = async (username: string, forumUserId: number, role: string) =>
    FakeUser.create({
      username,
      forumUserId,
      role,
      provider: 'local',
      password: 'x:00',
    });
  /** Signs in both cookies (embed and app) as this account. */
  const as = (username: string | null, forumUserId = 0) => {
    jar.embed_session = username
      ? signEmbedToken({ username, forumUserId })
      : undefined;
    jar.session = username
      ? signToken({
          username,
          role: 'viewer',
          provider: 'local',
          via: 'password',
        })
      : undefined;
  };
  const call = (method: string, body: unknown, origin = ORIGIN) =>
    new NextRequest(`${ORIGIN}/x`, {
      method,
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const buy = (s: Sheet, body: unknown, origin?: string) =>
    purchaseRoute.POST(call('POST', body, origin), {
      params: Promise.resolve({ id: s.id }),
    });
  const embedPut = (s: Sheet, body: unknown) =>
    embedRoute.PUT(call('PUT', body), {
      params: Promise.resolve({ id: s.id }),
    });
  const appPut = (s: Sheet, body: unknown) =>
    appRoute.PUT(call('PUT', body), {
      params: Promise.resolve({ slug: s.slug }),
    });

  try {
    await cleanup();
    const potion = await item({});
    const arrows = await item({ kind: 'ammo', price: 10, packSize: 20 });

    await test('buys: debit, delivery, event, audit and history', async () => {
      const s = await sheet();
      const res = await purchaseItems(s.id, order(arrows, 30, 3), buyer(s));
      assert.equal(res.replayed, false);
      const doc = await read(s.id);
      assert.equal(doc!.equipment!.gil, 70);
      assert.equal(readInventory(doc!.equipment!.inventory)[0].qty, 60);
      const [ev] = await events(s.id);
      assert.deepEqual(
        [ev.gil, ev.total, ev.gilBefore, ev.gilAfter, ev.location],
        [-30, 30, 100, 70, 'Torre Amarela']
      );
      assert.deepEqual(
        [ev.items![0].packs, ev.items![0].qty, ev.items![0].price],
        [3, 60, 10]
      );
      const audit = await SheetAudit.findOne({ playerId: s.id }).lean();
      assert.equal(audit!.via, 'shop-purchase');
      assert.equal(audit!.actor.isOwner, true);
      assert.deepEqual(
        audit!.changes.map((c) => c.label.split(' · ')[0]).sort(),
        ['Gil', 'Inventário']
      );
      const [view] = await getHistory(s.id);
      assert.equal(view.kind, 'purchase');
      assert.equal(view.total, 30);
      assert.equal(view.items![0].price, 10);
      const indexes = await Event.collection.indexes();
      assert.ok(indexes.some((i) => i.name === 'playerId_1_requestId_1'));
    });

    await test('two purchases at once with gil for one', async () => {
      const s = await sheet();
      const results = await Promise.allSettled([
        purchaseItems(s.id, order(potion), buyer(s)),
        purchaseItems(s.id, order(potion), buyer(s)),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      const lost = results.find((r) => r.status === 'rejected');
      assert.equal(
        (lost as PromiseRejectedResult).reason.code,
        'insufficient-gil'
      );
      const doc = await read(s.id);
      assert.equal(doc!.equipment!.gil, 0);
      assert.equal(readInventory(doc!.equipment!.inventory)[0].qty, 1);
      assert.equal((await events(s.id)).length, 1);
    });

    await test('same requestId twice, at once and later', async () => {
      const s = await sheet({ equipment: { gil: 500 } });
      const same = order(potion);
      const both = await Promise.all([
        purchaseItems(s.id, same, buyer(s)),
        purchaseItems(s.id, same, buyer(s)),
      ]);
      assert.deepEqual(both.map((r) => r.replayed).sort(), [false, true]);
      // Still answered after the sheet left the shop.
      await Player.updateOne({ _id: s.id }, { location: 'Estrada' });
      const again = await purchaseItems(s.id, same, buyer(s));
      assert.equal(again.replayed, true);
      assert.equal(again.purchase.gilAfter, 400);
      assert.equal((await read(s.id))!.equipment!.gil, 400);
      assert.equal((await events(s.id)).length, 1);
    });

    await test('same requestId with another cart: request-reused', async () => {
      const s = await sheet({ equipment: { gil: 500 } });
      const first = {
        requestId: order(potion).requestId,
        items: [
          { itemId: potion, packs: 1 },
          { itemId: arrows, packs: 2 },
        ],
        expectedTotal: 120,
      };
      await purchaseItems(s.id, first, buyer(s));
      const reordered = { ...first, items: [...first.items].reverse() };
      assert.equal(
        (await purchaseItems(s.id, reordered, buyer(s))).replayed,
        true
      );
      for (const items of [
        [first.items[0]],
        [first.items[0], { itemId: arrows, packs: 3 }],
      ]) {
        await assert.rejects(
          purchaseItems(s.id, { ...first, items }, buyer(s)),
          (e: { code?: string; status?: number }) =>
            e.code === 'request-reused' && e.status === 409
        );
      }

      // At once: one wins, the other cart is refused.
      const id = order(potion).requestId;
      const race = await Promise.allSettled([
        purchaseItems(s.id, { ...order(potion), requestId: id }, buyer(s)),
        purchaseItems(
          s.id,
          { ...order(potion, 200, 2), requestId: id },
          buyer(s)
        ),
      ]);
      assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
      const lost = race.find((r) => r.status === 'rejected');
      assert.equal(
        (lost as PromiseRejectedResult).reason.code,
        'request-reused'
      );
      assert.equal((await events(s.id)).length, 2);
    });

    await test('price changed, item off the shop, unsold kinds, gil, status', async () => {
      const s = await sheet();
      await fails(
        purchaseItems(s.id, order(potion, 90), buyer(s)),
        'price-changed'
      );
      const off = await item({ offShop: true });
      const event = await item({ kind: 'event' });
      for (const bad of [off, event, String(new Types.ObjectId())]) {
        await fails(
          purchaseItems(s.id, order(bad), buyer(s)),
          'item-unavailable'
        );
      }
      await fails(
        purchaseItems(s.id, order(potion, 200, 2), buyer(s)),
        'insufficient-gil'
      );
      await untouched(s);
      const away = await sheet({ location: 'Torre Amarela, térreo' });
      await fails(
        purchaseItems(away.id, order(potion), buyer(away)),
        'not-in-shop'
      );
      const draft = await sheet({ status: 'submitted' });
      await fails(
        purchaseItems(draft.id, order(potion), buyer(draft)),
        'sheet-not-approved'
      );
      await untouched(away);
    });

    await test('location changed in the middle of the purchase', async () => {
      const s = await sheet();
      const original = Player.updateOne;
      Player.updateOne = function (this: typeof Player, ...args: unknown[]) {
        Player.updateOne = original;
        const moved = Player.collection.updateOne(
          { _id: new Types.ObjectId(s.id) },
          { $set: { location: 'Estrada', updatedAt: new Date() } }
        );
        const query = original.apply(this, args as never);
        const exec = query.exec.bind(query);
        query.exec = (async () => {
          await moved;
          return exec();
        }) as typeof query.exec;
        return query;
      } as typeof Player.updateOne;
      try {
        await fails(
          purchaseItems(s.id, order(potion), buyer(s)),
          'not-in-shop'
        );
      } finally {
        Player.updateOne = original;
      }
      await untouched(s);
    });

    await test('event failure undoes the debit and the delivery', async () => {
      const s = await sheet();
      const original = Event.create;
      Event.create = (async () => {
        throw new Error('zz event failure');
      }) as typeof Event.create;
      try {
        await assert.rejects(
          purchaseItems(s.id, order(potion), buyer(s)),
          /zz event failure/
        );
      } finally {
        Event.create = original;
      }
      await untouched(s);
      assert.equal(await SheetAudit.countDocuments({ playerId: s.id }), 0);
    });

    await test('route: visitor, other player and non-owner staff refused', async () => {
      const s = await sheet();
      const other = await sheet();
      await user(`zz-dono-${s.n}`, s.owner, 'viewer');
      await user(`zz-dono-${other.n}`, other.owner, 'viewer');
      await user('zz-staff', BASE + 9000, 'admin');
      const expect = async (status: number, code: string, origin?: string) => {
        const res = await buy(s, order(potion), origin);
        assert.equal(res.status, status);
        assert.equal((await res.json()).code, code);
      };
      as(null);
      await expect(401, 'unauthenticated');
      as(`zz-dono-${other.n}`, other.owner);
      await expect(403, 'not-owner');
      as('zz-staff', BASE + 9000);
      await expect(403, 'not-owner');
      as(`zz-dono-${s.n}`, s.owner);
      await expect(403, 'invalid-origin', 'https://evil.test');
      await untouched(s);
      const res = await buy(s, order(potion));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.player.equipment.gil, 0);
      assert.equal(body.player.location, 'Torre Amarela');
      assert.equal(body.history[0].kind, 'purchase');
    });

    await test('a stale staff edit gets 409 (embed and app)', async () => {
      const s = await sheet({ equipment: { gil: 500 } });
      const loaded = (await read(s.id))!.updatedAt.toISOString();
      await purchaseItems(s.id, order(potion), buyer(s));
      as('zz-staff', BASE + 9000);
      const stale = { gil: 500 };
      const res = await embedPut(s, {
        fields: { equipment: stale },
        updatedAt: loaded,
      });
      assert.equal(res.status, 409);
      const app = await appPut(s, { equipment: stale, updatedAt: loaded });
      assert.equal(app.status, 409);
      assert.equal((await read(s.id))!.equipment!.gil, 400);
      const fresh = (await read(s.id))!.updatedAt.toISOString();
      const ok = await appPut(s, { subtitle: 'ok', updatedAt: fresh });
      assert.equal(ok.status, 200);
    });

    await test('equipment without updatedAt: 409 (embed and app)', async () => {
      const s = await sheet({ equipment: { gil: 500 } });
      as('zz-staff', BASE + 9000);
      const equipment = { gil: 900 };
      assert.equal((await embedPut(s, { fields: { equipment } })).status, 409);
      assert.equal((await appPut(s, { equipment })).status, 409);
      assert.equal((await read(s.id))!.equipment!.gil, 500);
      const updatedAt = (await read(s.id))!.updatedAt.toISOString();
      assert.equal((await appPut(s, { equipment, updatedAt })).status, 200);
      assert.equal((await read(s.id))!.equipment!.gil, 900);
    });

    await test('a purchase between the staff read and write: 409', async () => {
      const s = await sheet({ equipment: { gil: 500 } });
      const original = Player.findOneAndUpdate;
      Player.findOneAndUpdate = function (
        this: typeof Player,
        ...args: unknown[]
      ) {
        Player.findOneAndUpdate = original;
        const bought = purchaseItems(s.id, order(potion), buyer(s));
        const query = original.apply(this, args as never);
        const exec = query.exec.bind(query);
        query.exec = (async () => {
          await bought;
          return exec();
        }) as typeof query.exec;
        return query;
      } as typeof Player.findOneAndUpdate;
      try {
        await assert.rejects(
          staffEditSheet(
            s.id,
            { fields: { subtitle: 'velho' } },
            { username: 'zz-staff', forumUserId: BASE + 9000, isStaff: true }
          ),
          (e: { status?: number }) => e.status === 409
        );
      } finally {
        Player.findOneAndUpdate = original;
      }
      assert.equal((await read(s.id))!.equipment!.gil, 400);
    });

    await test('location: staff writes it clean; the owner never, by any route', async () => {
      const s = await sheet({ location: 'Estrada' });
      // The owner is an admin: still just the player on their own sheet.
      await user(`zz-dono-${s.n}`, s.owner, 'admin');
      as(`zz-dono-${s.n}`, s.owner);
      const body = { location: 'Torre Amarela' };
      assert.equal((await embedPut(s, { fields: body })).status, 403);
      assert.equal((await appPut(s, body)).status, 403);
      assert.equal((await read(s.id))!.location, 'Estrada');

      const draft = await sheet({ status: 'draft', location: undefined });
      await user(`zz-dono-${draft.n}`, draft.owner, 'viewer');
      as(`zz-dono-${draft.n}`, draft.owner);
      const res = await draftRoute.PATCH(
        call('PATCH', { fields: { ...body, subtitle: 'salvo' } }),
        { params: Promise.resolve({ id: draft.id }) }
      );
      assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
      assert.equal((await read(draft.id))!.location, undefined);

      as('zz-staff', BASE + 9000);
      assert.equal(
        (await embedPut(s, { fields: { location: '  Porto  ' } })).status,
        200
      );
      assert.equal((await read(s.id))!.location, 'Porto');
      const long = { location: ` ${'a'.repeat(200)} ` };
      assert.equal((await appPut(s, long)).status, 200);
      assert.equal((await read(s.id))!.location!.length, 120);
      const audit = await SheetAudit.findOne({
        playerId: s.id,
        via: 'embed-edit',
      }).lean();
      assert.equal(audit!.changes[0].label, 'Localização');
    });

    await test('app edit without a linked forum account is refused', async () => {
      const s = await sheet();
      await FakeUser.create({
        username: 'zz-solto',
        role: 'admin',
        provider: 'local',
        password: 'x:00',
      });
      as('zz-solto');
      assert.equal((await appPut(s, { subtitle: 'x' })).status, 403);
    });
  } finally {
    await cleanup();
    await FakeUser.collection.drop().catch(() => {});
    await disconnectDB();
  }
  console.log(`\n${passed} passed`);
}

void main();
