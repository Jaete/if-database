/**
 * Ledger da aventura contra o banco REAL, só com dados de teste: tópicos
 * 990000000+, fichas `zz-adv-test-*` e itens `zz-adv-test-item-*`, tudo
 * apagado antes e depois. Roda com `ALLOW_DB_TESTS=1`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990000000;
const T = (n: number) => TOPIC_MIN + 500 + n;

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
const reject = (fn: () => Promise<unknown>, status: number, label: string) =>
  assert.rejects(fn, (e: { status?: number }) => e.status === status, label);

const admin = { username: 'adm-teste', forumUserId: 11, role: 'admin' };
const narA = { username: 'nar-a', forumUserId: 12, role: 'narrator' };
const narB = { username: 'nar-b', forumUserId: 13, role: 'narrator' };
const viewer = { username: 'viewer', forumUserId: 14, role: 'viewer' };
const OWNER = 987660001;

async function main() {
  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: Item } = await import('../db/items/items');
  const { default: AdventureLog } =
    await import('../db/adventureLogs/adventureLogs');
  const svc = await import('../services/adventure.service');
  const ledger = await import('../services/adventureLedger.service');
  const { LEDGER_MAX } = await import('../lib/adventureLedger');
  const { summarizeEntry } = await import('../lib/adventureLedgerSummary');

  const cleanup = async () => {
    const advs = await Adventure.find({ forumTopicId: { $gte: TOPIC_MIN } })
      .select('_id')
      .lean();
    await AdventureLog.deleteMany({
      adventureId: { $in: advs.map((a) => a._id) },
    });
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    await Player.deleteMany({ slug: /^zz-adv-test-/ });
    await Item.deleteMany({ slug: /^zz-adv-test-item-/ });
  };
  const finish = async (code?: number) => {
    await cleanup();
    if (code !== undefined) process.exit(code);
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void finish(130));
  }

  try {
    await cleanup();
    await svc.ensureIndexes();

    let n = 0;
    const sheet = async (extra: Record<string, unknown> = {}) => {
      n += 1;
      const p = await Player.create({
        slug: `zz-adv-test-${Date.now()}-${n}`,
        name: `Teste ${n}`,
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: OWNER + n,
        ownerUsername: `dono${n}`,
        status: 'approved',
        ...extra,
      });
      return String(p._id);
    };
    const item = async (extra: Record<string, unknown> = {}) => {
      n += 1;
      const doc = await Item.create({
        name: `Item Teste ${n}`,
        slug: `zz-adv-test-item-${Date.now()}-${n}`,
        kind: 'consumable',
        categoryId: new Types.ObjectId(),
        categoryKey: 'zz',
        categoryName: 'zz',
        shop: 'app',
        source: {
          source: 'app',
          topic: 'zz',
          key: `zz-adv-test:${n}:${Date.now()}`,
        },
        ...extra,
      });
      return { id: String(doc._id), name: doc.name as string };
    };

    await svc.createAdventure(T(1), narA).catch(async () => {
      // forum unreachable: create straight
    });
    if (!(await Adventure.exists({ forumTopicId: T(1) }))) {
      await Adventure.create({
        forumTopicId: T(1),
        narratorForumUserId: narA.forumUserId,
        narratorUsername: narA.username,
        status: 'active',
        participants: [],
      });
    }
    const p1 = await sheet();
    const p2 = await sheet();
    const outsider = await sheet();
    const own = await sheet({ ownerForumUserId: narA.forumUserId });
    const potion = await item();
    const service = await item({ kind: 'service' });
    const hidden = await item({ offShop: true });
    await svc.addParticipant(T(1), p1, narA);
    await svc.addParticipant(T(1), p2, narA);

    const xpInput = (ids: string[], xp = 100) => ({
      kind: 'xp',
      reason: 'derrotaram o golem',
      recipients: ids.map((playerId) => ({ playerId, xp })),
    });
    const itemInput = (
      id: string,
      items = [{ itemId: potion.id, name: 'x', qty: 2 }],
      gil?: number
    ) => ({
      kind: 'item',
      recipients: [{ playerId: id, items, ...(gil ? { gil } : {}) }],
    });
    const raw = () => Adventure.findOne({ forumTopicId: T(1) }).lean();
    let entryId = '';
    let rev = 1;

    await test('narrator creates an xp entry; sheet and xp untouched', async () => {
      const before = (await raw())!.updatedAt;
      await new Promise((r) => setTimeout(r, 15));
      const e = await ledger.createLedgerEntry(T(1), narA, xpInput([p1, p2]), {
        forumPostId: 777,
      });
      assert.equal(e.status, 'open');
      assert.equal(e.rev, 1);
      assert.equal(e.forumPostId, 777);
      assert.equal(e.recipients.length, 2);
      assert.ok(e.recipients[0].name.startsWith('Teste'));
      entryId = e.id;
      const after = (await raw())!;
      assert.ok(after.updatedAt > before, 'updatedAt bumped');
      const sh = await Player.findById(p1).lean<{
        experience: { current: number };
      }>();
      assert.equal(sh!.experience.current, 0);
    });

    await test('permissions: other narrator, viewer, anon refused; admin ok', async () => {
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), narB, xpInput([p1]), {
            forumPostId: 1,
          }),
        403,
        'other'
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), viewer, xpInput([p1]), {
            forumPostId: 1,
          }),
        403,
        'viewer'
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), null, xpInput([p1]), {
            forumPostId: 1,
          }),
        401,
        'anon'
      );
      const e = await ledger.createLedgerEntry(T(1), admin, xpInput([p1], 5), {
        forumPostId: 778,
      });
      await ledger.deleteLedgerEntry(
        T(1),
        new Types.ObjectId(e.id),
        admin,
        e.rev
      );
    });

    await test('recipient rules: outside group 400, own sheet 403, bad post 400', async () => {
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), narA, xpInput([outsider]), {
            forumPostId: 1,
          }),
        400,
        'outsider'
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {
            forumPostId: 0,
          }),
        400,
        'post'
      );
      await reject(
        () => ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {}),
        400,
        'no post'
      );
      // The sheet of the actor (an admin acting) is refused even in the group.
      await Adventure.updateOne(
        { forumTopicId: T(1) },
        {
          $push: {
            participants: {
              playerId: own,
              addedAt: new Date(),
              addedByForumUserId: 1,
            },
          },
        }
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), narA, xpInput([own]), {
            forumPostId: 1,
          }),
        403,
        'own narrator'
      );
      await reject(
        () =>
          ledger.createLedgerEntry(
            T(1),
            { ...admin, forumUserId: narA.forumUserId },
            xpInput([own]),
            { forumPostId: 1 }
          ),
        403,
        'own actor'
      );
      await Adventure.updateOne(
        { forumTopicId: T(1) },
        { $pull: { participants: { playerId: new Types.ObjectId(own) } } }
      );
    });

    await test('items: catalog name wins; missing/service/offShop refused', async () => {
      const e = await ledger.createLedgerEntry(
        T(1),
        narA,
        itemInput(
          p1,
          [{ itemId: potion.id, name: 'nome do cliente', qty: 2 }],
          150
        ),
        { forumPostId: 800 }
      );
      assert.equal(e.recipients[0].items![0].name, potion.name);
      assert.equal(e.recipients[0].gil, 150);
      await ledger.deleteLedgerEntry(
        T(1),
        new Types.ObjectId(e.id),
        narA,
        e.rev
      );
      const bad = (id: string) =>
        ledger.createLedgerEntry(
          T(1),
          narA,
          itemInput(p1, [{ itemId: id, name: 'x', qty: 1 }]),
          { forumPostId: 1 }
        );
      await reject(() => bad(new Types.ObjectId().toString()), 400, 'missing');
      await reject(() => bad(service.id), 400, 'service');
      await reject(() => bad(hidden.id), 400, 'offShop');
    });

    await test('only gil is a valid item entry', async () => {
      const e = await ledger.createLedgerEntry(
        T(1),
        narA,
        { kind: 'item', recipients: [{ playerId: p1, gil: 50 }] },
        { forumPostId: 801 }
      );
      await ledger.deleteLedgerEntry(
        T(1),
        new Types.ObjectId(e.id),
        narA,
        e.rev
      );
    });

    await test('update: rev checked, kind fixed, rev bumped, log before/after', async () => {
      const id = new Types.ObjectId(entryId);
      const e = await ledger.updateLedgerEntry(
        T(1),
        id,
        narA,
        xpInput([p1], 300),
        1
      );
      assert.equal(e.rev, 2);
      assert.equal(e.recipients.length, 1);
      assert.equal(e.recipients[0].xp, 300);
      rev = e.rev;
      await reject(
        () => ledger.updateLedgerEntry(T(1), id, narA, xpInput([p1], 1), 1),
        409,
        'stale rev'
      );
      await reject(
        () => ledger.updateLedgerEntry(T(1), id, narA, itemInput(p1), rev),
        400,
        'kind change'
      );
      await reject(
        () =>
          ledger.updateLedgerEntry(
            T(1),
            new Types.ObjectId(),
            narA,
            xpInput([p1]),
            1
          ),
        404,
        'unknown'
      );
      await reject(
        () => ledger.updateLedgerEntry(T(1), id, narB, xpInput([p1]), rev),
        403,
        'other narrator'
      );
    });

    await test('removeParticipant is refused while an open entry holds the sheet', async () => {
      await assert.rejects(
        () => svc.removeParticipant(T(1), p1, narA),
        (e: {
          status?: number;
          message?: string;
          data?: { entryIds?: string[] };
        }) =>
          e.status === 409 &&
          /apague ou edite/.test(e.message ?? '') &&
          e.data?.entryIds?.[0] === entryId
      );
      // p2 was dropped from the entry by the edit: it can leave
      await svc.removeParticipant(T(1), p2, narA);
      await ledger.deleteLedgerEntry(
        T(1),
        new Types.ObjectId(entryId),
        narA,
        rev
      );
      await svc.removeParticipant(T(1), p1, narA);
      await svc.addParticipant(T(1), p1, narA);
    });

    await test('public listing and view carry the ledger; no errors leak', async () => {
      const e = await ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {
        forumPostId: 900,
      });
      await Adventure.updateOne(
        { forumTopicId: T(1) },
        {
          $set: {
            'participants.$[p].xpError': 'segredo',
            'participants.$[p].lootError': 'segredo2',
          },
        },
        { arrayFilters: [{ 'p.playerId': new Types.ObjectId(p1) }] }
      );
      const list = await ledger.listLedger(T(1));
      const text = JSON.stringify(list);
      assert.ok(list.some((x) => x.id === e.id));
      assert.ok(!/segredo|xpError|lootError|createdByForumUserId/.test(text));
      const pub = JSON.stringify(await svc.getAdventureView(T(1)));
      assert.ok(!/segredo/.test(pub), 'public view');
      assert.ok(
        /segredo2/.test(
          JSON.stringify(
            await svc.getAdventureView(T(1), { includeErrors: true })
          )
        )
      );
      assert.match(
        summarizeEntry(list.find((x) => x.id === e.id)!),
        /^\+100 XP: Teste \d+ — derrotaram o golem$/
      );
      await ledger.deleteLedgerEntry(
        T(1),
        new Types.ObjectId(e.id),
        narA,
        e.rev
      );
    });

    await test('settled entries are locked', async () => {
      const e = await ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {
        forumPostId: 901,
      });
      await Adventure.updateOne(
        { forumTopicId: T(1), 'ledger._id': new Types.ObjectId(e.id) },
        { $set: { 'ledger.$.status': 'settled' } }
      );
      const id = new Types.ObjectId(e.id);
      await reject(
        () => ledger.updateLedgerEntry(T(1), id, narA, xpInput([p1]), e.rev),
        409,
        'edit'
      );
      await reject(
        () => ledger.deleteLedgerEntry(T(1), id, admin, e.rev),
        409,
        'delete'
      );
      // a settled entry no longer holds the sheet
      await Adventure.updateOne(
        { forumTopicId: T(1) },
        { $pull: { ledger: { _id: id } } }
      );
    });

    await test('finished adventure refuses writes (409)', async () => {
      await svc.createAdventure(T(2), narA).catch(() => null);
      if (!(await Adventure.exists({ forumTopicId: T(2) }))) {
        await Adventure.create({
          forumTopicId: T(2),
          narratorForumUserId: narA.forumUserId,
          narratorUsername: narA.username,
          status: 'active',
          participants: [
            {
              playerId: new Types.ObjectId(outsider),
              addedAt: new Date(),
              addedByForumUserId: 1,
            },
          ],
        });
      }
      const e = await ledger.createLedgerEntry(
        T(2),
        narA,
        xpInput([outsider]),
        { forumPostId: 5 }
      );
      await Adventure.updateOne(
        { forumTopicId: T(2) },
        { $set: { status: 'finished' } }
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(2), narA, xpInput([outsider]), {
            forumPostId: 5,
          }),
        409,
        'create'
      );
      await reject(
        () =>
          ledger.updateLedgerEntry(
            T(2),
            new Types.ObjectId(e.id),
            narA,
            xpInput([outsider]),
            e.rev
          ),
        409,
        'update'
      );
      await reject(
        () =>
          ledger.deleteLedgerEntry(T(2), new Types.ObjectId(e.id), narA, e.rev),
        409,
        'delete'
      );
      // still readable publicly
      assert.equal((await ledger.listLedger(T(2))).length, 1);
    });

    await test('limit of LEDGER_MAX entries (409)', async () => {
      const filler = Array.from({ length: LEDGER_MAX }, () => ({
        _id: new Types.ObjectId(),
        kind: 'xp',
        recipients: [{ playerId: new Types.ObjectId(p1), xp: 1 }],
        reason: 'x',
        status: 'open',
        rev: 1,
        createdAt: new Date(),
        createdByForumUserId: 1,
        createdByUsername: 'x',
      }));
      await Adventure.collection.updateOne(
        { forumTopicId: T(1) },
        { $set: { ledger: filler.map((f) => f) } }
      );
      await reject(
        () =>
          ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {
            forumPostId: 2,
          }),
        409,
        'cap'
      );
      await Adventure.collection.updateOne(
        { forumTopicId: T(1) },
        { $set: { ledger: [] } }
      );
    });

    await test('log records ledgerAdd, ledgerEdit and ledgerDelete', async () => {
      const adv = (await raw())!;
      const e = await ledger.createLedgerEntry(T(1), narA, xpInput([p1]), {
        forumPostId: 950,
      });
      const id = new Types.ObjectId(e.id);
      const e2 = await ledger.updateLedgerEntry(
        T(1),
        id,
        narA,
        xpInput([p1], 7),
        1
      );
      await ledger.deleteLedgerEntry(T(1), id, narA, e2.rev);
      const logs = await AdventureLog.find({ adventureId: adv._id }).lean();
      const by = (a: string) => logs.filter((l) => l.action === a);
      assert.ok(by('ledgerAdd').length >= 1);
      assert.ok(by('ledgerEdit').length >= 1);
      assert.ok(by('ledgerDelete').length >= 1);
      const edit = by('ledgerEdit').find((l) =>
        JSON.stringify(l.changes).includes(e.id)
      )!;
      assert.equal(edit.via, 'embed');
      assert.ok(edit.changes?.[0].before && edit.changes[0].after);
      const del = by('ledgerDelete').find((l) =>
        JSON.stringify(l.changes).includes(e.id)
      )!;
      assert.ok(
        (del.changes![0].before as { recipients: unknown[] }).recipients.length
      );
    });

    const mkAdv = async (topic: number, ids: string[]) => {
      await Adventure.create({
        forumTopicId: topic,
        narratorForumUserId: narA.forumUserId,
        narratorUsername: narA.username,
        status: 'active',
        participants: ids.map((id) => ({
          playerId: id,
          addedAt: new Date(),
          addedByForumUserId: narA.forumUserId,
        })),
      });
    };

    await test('update edits only its own entry when ledger and participants indexes differ', async () => {
      const [q1, q2, q3, q4] = [
        await sheet(),
        await sheet(),
        await sheet(),
        await sheet(),
      ];
      await mkAdv(T(60), [q1, q2, q3, q4]);
      const e0 = await ledger.createLedgerEntry(
        T(60),
        narA,
        xpInput([q1], 10),
        {
          forumPostId: 1,
        }
      );
      const e1 = await ledger.createLedgerEntry(
        T(60),
        narA,
        xpInput([q2], 20),
        {
          forumPostId: 2,
        }
      );
      const e2 = await ledger.createLedgerEntry(
        T(60),
        narA,
        xpInput([q3], 30),
        {
          forumPostId: 3,
        }
      );
      // Recipients sit at participants[2] and [3]; the target is ledger[0].
      await ledger.updateLedgerEntry(
        T(60),
        new Types.ObjectId(e0.id),
        narA,
        xpInput([q3, q4], 55),
        e0.rev
      );
      const list = await ledger.listLedger(T(60));
      const by = (id: string) => list.find((e) => e.id === id)!;
      assert.deepEqual(
        by(e0.id).recipients.map((r) => [r.xp]),
        [[55], [55]]
      );
      assert.equal(by(e0.id).rev, 2);
      assert.deepEqual(
        by(e1.id).recipients.map((r) => r.xp),
        [20]
      );
      assert.equal(by(e1.id).rev, 1);
      assert.deepEqual(
        by(e2.id).recipients.map((r) => r.xp),
        [30]
      );
      assert.equal(by(e2.id).rev, 1);
    });

    await test('update without reason: the log "after" has no reason', async () => {
      const q = await sheet();
      await mkAdv(T(61), [q]);
      const e = await ledger.createLedgerEntry(
        T(61),
        narA,
        {
          kind: 'item',
          reason: 'antigo',
          recipients: [{ playerId: q, gil: 5 }],
        },
        { forumPostId: 1 }
      );
      await ledger.updateLedgerEntry(
        T(61),
        new Types.ObjectId(e.id),
        narA,
        { kind: 'item', recipients: [{ playerId: q, gil: 6 }] },
        e.rev
      );
      const log = await AdventureLog.findOne({
        forumTopicId: T(61),
        action: 'ledgerEdit',
      }).lean();
      const change = log!.changes![0] as unknown as {
        before: { reason: string | null };
        after: { reason: string | null };
      };
      assert.equal(change.before.reason, 'antigo');
      assert.equal(change.after.reason, null);
    });

    await test('race: createLedgerEntry x removeParticipant never leaves an open entry for a removed sheet', async () => {
      for (let i = 0; i < 6; i += 1) {
        const [q, keep] = [await sheet(), await sheet()];
        const topic = T(70 + i);
        await mkAdv(topic, [q, keep]);
        const results = await Promise.allSettled([
          ledger.createLedgerEntry(topic, narA, xpInput([q]), {
            forumPostId: 1,
          }),
          svc.removeParticipant(topic, q, narA),
        ]);
        const adv = (await Adventure.findOne({ forumTopicId: topic }).lean())!;
        const inGroup = adv.participants.some((p) => String(p.playerId) === q);
        const held = (adv.ledger ?? []).some((e) =>
          e.recipients.some((r) => String(r.playerId) === q)
        );
        assert.ok(!(held && !inGroup), 'open entry for a removed sheet');
        const ok = results.filter((r) => r.status === 'fulfilled').length;
        assert.equal(ok, 1, 'exactly one of the two wins');
      }
    });

    await test('race: updateLedgerEntry x finishAdventure: never both, and the paid value is the reviewed one', async () => {
      for (let i = 0; i < 4; i += 1) {
        const [q, r] = [await sheet(), await sheet()];
        const topic = T(80 + i);
        await mkAdv(topic, [q, r]);
        const e = await ledger.createLedgerEntry(
          topic,
          narA,
          xpInput([q], 40),
          { forumPostId: 1 }
        );
        const { ledgerSeal } = await import('../lib/adventureLedger');
        const seal = ledgerSeal(
          (await Adventure.findOne({ forumTopicId: topic }).lean())!.ledger ??
            []
        );
        const results = await Promise.allSettled([
          ledger.updateLedgerEntry(
            topic,
            new Types.ObjectId(e.id),
            narA,
            xpInput([q], 99),
            e.rev
          ),
          svc.finishAdventure(topic, narA, { xpAll: 0, ledgerSeal: seal }),
        ]);
        const [upd, fin] = results;
        assert.ok(
          !(upd.status === 'fulfilled' && fin.status === 'fulfilled'),
          'update and finish cannot both win'
        );
        if (fin.status === 'fulfilled') {
          const doc = await Player.findById(q).lean<{
            experience: { current: number };
          }>();
          assert.equal(doc!.experience.current, 40, 'reviewed value paid');
        }
      }
    });
  } finally {
    await finish();
    const left =
      (await Player.countDocuments({ slug: /^zz-adv-test-/ })) +
      (await Adventure.countDocuments({ forumTopicId: { $gte: TOPIC_MIN } }));
    if (left) {
      console.error('FAIL  leftovers after cleanup:', left);
      process.exitCode = 1;
    }
  }
  console.log(`${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
