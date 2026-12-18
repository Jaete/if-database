/**
 * Cascata ficha -> eventos contra o banco REAL, só em fichas temporárias
 * (`description: 'zz-cascade-test'`). Roda com
 * `ALLOW_DB_TESTS=1 npm run test:player-cascade`; sem a variável, recusa.
 * Fichas e eventos criados aqui são apagados antes e depois.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';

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

const MARK = 'zz-cascade-test';

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const { default: HpRoll } = await import('../db/playerProgress/hpRolls');
  const { default: CreationRoll } =
    await import('../db/playerProgress/creationRolls');

  const ids = new Set<string>();
  const cleanup = async () => {
    const found = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of found) ids.add(String(p._id));
    await Event.deleteMany({ playerId: { $in: [...ids] } });
    await HpRoll.deleteMany({ playerId: { $in: [...ids] } });
    await CreationRoll.deleteMany({ playerId: { $in: [...ids] } });
    await Audit.deleteMany({ playerId: { $in: [...ids] } });
    await Player.deleteMany({ description: MARK });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => void cleanup().finally(() => process.exit(130)));
  }
  await cleanup();

  let n = 0;
  const makePlayer = async () => {
    n += 1;
    const p = await Player.create({
      name: `Cascata ${n}`,
      slug: `zz-cascade-test-${Date.now()}-${n}`,
      description: MARK,
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      level: 1,
      experience: { current: 0, nextLevel: 0 },
      ownerForumUserId: 987654400 + n,
      ownerUsername: `dono${n}`,
      status: 'approved',
    });
    ids.add(String(p._id));
    return p;
  };
  const addEvents = (playerId: unknown, count: number) =>
    Event.insertMany(
      Array.from({ length: count }, () => ({
        playerId,
        kind: 'grant',
        amount: 10,
        reason: MARK,
        byUsername: 'zz-cascade',
        byForumUserId: 1,
      }))
    );
  const eventsOf = (playerId: unknown) =>
    Event.countDocuments({ playerId: playerId as never });

  await test('deleteOne apaga os eventos da ficha e só os dela', async () => {
    const a = await makePlayer();
    const b = await makePlayer();
    await addEvents(a._id, 3);
    await addEvents(b._id, 2);
    await Player.deleteOne({ _id: a._id });
    assert.equal(await eventsOf(a._id), 0);
    assert.equal(await eventsOf(b._id), 2);
  });

  await test('deleteMany apaga os eventos de todas as fichas removidas', async () => {
    const a = await makePlayer();
    const b = await makePlayer();
    const keep = await makePlayer();
    await addEvents(a._id, 2);
    await addEvents(b._id, 2);
    await addEvents(keep._id, 1);
    await Player.deleteMany({ _id: { $in: [a._id, b._id] } });
    assert.equal(await eventsOf(a._id), 0);
    assert.equal(await eventsOf(b._id), 0);
    assert.equal(await eventsOf(keep._id), 1);
  });

  await test('findOneAndDelete também cascateia', async () => {
    const a = await makePlayer();
    await addEvents(a._id, 2);
    await Player.findOneAndDelete({ _id: a._id });
    assert.equal(await eventsOf(a._id), 0);
  });

  await test('deleteOne com filtro largo só limpa a ficha que sumiu', async () => {
    const a = await makePlayer();
    const b = await makePlayer();
    await addEvents(a._id, 2);
    await addEvents(b._id, 2);
    await Player.deleteOne({ _id: { $in: [a._id, b._id] } });
    const left = (await Player.countDocuments({
      _id: { $in: [a._id, b._id] },
    })) as number;
    assert.equal(left, 1, 'só uma ficha foi apagada');
    const evA = await eventsOf(a._id);
    const evB = await eventsOf(b._id);
    assert.equal(evA + evB, 2, 'os eventos da ficha que sobrou ficam');
  });

  await test('a auditoria da ficha NÃO é apagada pela cascata', async () => {
    const a = await makePlayer();
    await Audit.create({
      playerId: a._id,
      via: 'app-delete',
      actor: { username: 'zz-cascade', forumUserId: 1 },
      changes: [],
    });
    await Player.deleteOne({ _id: a._id });
    assert.equal(await Audit.countDocuments({ playerId: a._id }), 1);
  });

  const addRolls = async (playerId: never) => {
    const tag = `${MARK}-${Date.now()}-${Math.random()}`;
    await HpRoll.create({
      rollId: `${tag}-hp`,
      playerId,
      level: 2,
      die: 8,
      result: 5,
      byUsername: 'zz-cascade',
      byForumUserId: 1,
    });
    await CreationRoll.create({
      rollId: `${tag}-cr`,
      playerId,
      kind: 'attributes',
      byUsername: 'zz-cascade',
      byForumUserId: 1,
    });
  };
  const rollsOf = async (playerId: unknown) =>
    (await HpRoll.countDocuments({ playerId: playerId as never })) +
    (await CreationRoll.countDocuments({ playerId: playerId as never }));

  await test('rolagens de vida e de criação também cascateiam', async () => {
    const a = await makePlayer();
    const b = await makePlayer();
    await addEvents(a._id, 1);
    await addRolls(a._id as never);
    await addRolls(b._id as never);
    assert.equal(await rollsOf(a._id), 2);
    await Player.deleteOne({ _id: a._id });
    assert.equal(await rollsOf(a._id), 0);
    assert.equal(await eventsOf(a._id), 0);
    assert.equal(await rollsOf(b._id), 2, 'a outra ficha não é tocada');
  });

  await test('excluir ficha sem eventos não falha', async () => {
    const a = await makePlayer();
    const res = await Player.deleteOne({ _id: a._id });
    assert.equal(res.deletedCount, 1);
  });

  await cleanup();
  const leftover =
    (await Player.countDocuments({ description: MARK })) +
    (await Event.countDocuments({ playerId: { $in: [...ids] } })) +
    (await HpRoll.countDocuments({ playerId: { $in: [...ids] } })) +
    (await CreationRoll.countDocuments({ playerId: { $in: [...ids] } })) +
    (await Audit.countDocuments({ playerId: { $in: [...ids] } }));
  console.log(`\n${passed} ok, sobras: ${leftover}`);
  if (leftover) process.exitCode = 1;
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
