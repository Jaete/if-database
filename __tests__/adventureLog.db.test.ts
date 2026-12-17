/**
 * Log de aventuras contra o banco REAL, só com dados de teste: tópicos
 * 990000900+, apagados antes e depois. Roda com
 * `ALLOW_DB_TESTS=1 npx tsx __tests__/adventureLog.db.test.ts`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990000900;
const T = (n: number) => TOPIC_MIN + n;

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

async function main() {
  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: AdventureLog } =
    await import('../db/adventureLogs/adventureLogs');
  const { recordAdventureLog, listAdventureLogs } =
    await import('../services/adventureLog.service');

  const cleanup = () =>
    AdventureLog.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });

  await cleanup();
  try {
    const adventureId = new Types.ObjectId();
    const base = {
      adventureId,
      via: 'app' as const,
      byUsername: 'adm-teste',
      byForumUserId: 11,
    };

    await test('grava uma entrada com changes e snapshot', async () => {
      await recordAdventureLog({
        ...base,
        forumTopicId: T(1),
        action: 'update',
        changes: [{ field: 'topicTitle', before: 'A', after: 'B' }],
      });
      const row = await AdventureLog.findOne({ forumTopicId: T(1) }).lean();
      assert.ok(row);
      assert.equal(row.action, 'update');
      assert.equal(row.via, 'app');
      assert.equal(String(row.adventureId), String(adventureId));
      assert.deepEqual(row.changes?.[0]?.before, 'A');
      assert.ok(row.at instanceof Date);
    });

    await test('lista por tópico, mais recente primeiro, só o do tópico', async () => {
      const t = T(2);
      const now = Date.now();
      await AdventureLog.create([
        {
          ...base,
          forumTopicId: t,
          action: 'create',
          at: new Date(now - 3000),
        },
        {
          ...base,
          forumTopicId: t,
          action: 'addParticipant',
          at: new Date(now - 1000),
        },
        {
          ...base,
          forumTopicId: t,
          action: 'delete',
          at: new Date(now - 2000),
          snapshot: { x: 1 },
        },
        { ...base, forumTopicId: T(3), action: 'create', at: new Date(now) },
      ]);
      const rows = await listAdventureLogs(t);
      assert.deepEqual(
        rows.map((r) => r.action),
        ['addParticipant', 'delete', 'create']
      );
      assert.ok(rows.every((r) => r.forumTopicId === t));
      assert.equal(typeof rows[0].id, 'string');
      assert.equal(rows[0].adventureId, String(adventureId));
      assert.equal(typeof rows[0].at, 'string');
      assert.equal(await listAdventureLogs(t, 2).then((r) => r.length), 2);
    });

    await test('recordAdventureLog não lança com entrada inválida (sem adventureId)', async () => {
      const before = await AdventureLog.countDocuments({ forumTopicId: T(4) });
      await assert.doesNotReject(
        recordAdventureLog({
          forumTopicId: T(4),
          action: 'create',
          via: 'app',
        } as unknown as Parameters<typeof recordAdventureLog>[0])
      );
      const after = await AdventureLog.countDocuments({ forumTopicId: T(4) });
      assert.equal(after, before);
    });
  } finally {
    await cleanup();
    const left = await AdventureLog.countDocuments({
      forumTopicId: { $gte: TOPIC_MIN },
    });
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
