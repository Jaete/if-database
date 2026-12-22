/**
 * Change stream on the REAL adventures collection: a real service mutation
 * fires the event of its topic and not another one. Only test data (topics
 * 990000000+, `zz-adv-test-*`), all removed. Needs a replica set (Atlas):
 * without one it warns and skips. `ALLOW_DB_TESTS=1`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC_MIN = 990000000;
const A = TOPIC_MIN + 700;
const B = TOPIC_MIN + 701;
const nar = { username: 'nar-ev', forumUserId: 12, role: 'narrator' };
const OWNER = 987670001;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const ledger = await import('../services/adventureLedger.service');
  const svc = await import('../services/adventure.service');
  const { adventureEvents } = await import('../lib/adventureEvents');

  const cleanup = async () => {
    await Adventure.deleteMany({ forumTopicId: { $gte: TOPIC_MIN } });
    await Player.deleteMany({ slug: /^zz-adv-test-/ });
  };
  const events = adventureEvents();
  const finish = async (code: number) => {
    events.shutdown();
    await cleanup();
    await disconnectDB();
    process.exit(code);
  };

  let code = 0;
  try {
    await cleanup();
    await svc.ensureIndexes();
    const player = await Player.create({
      slug: `zz-adv-test-ev-${Date.now()}`,
      name: 'Teste Ev',
      race: 'Humano',
      gender: 'x',
      class: 'Teste',
      level: 1,
      experience: { current: 0, nextLevel: 0 },
      ownerForumUserId: OWNER,
      ownerUsername: 'donoev',
      status: 'approved',
    });
    for (const topic of [A, B]) {
      await Adventure.create({
        forumTopicId: topic,
        narratorForumUserId: nar.forumUserId,
        narratorUsername: nar.username,
        status: 'active',
        participants: [],
      });
    }
    await svc.addParticipant(A, String(player._id), nar);

    const hits = { a: 0, b: 0 };
    const offA = events.subscribe(A, () => (hits.a += 1))!;
    const offB = events.subscribe(B, () => (hits.b += 1))!;

    // Wait for the stream to open; a standalone server refuses $changeStream.
    for (let i = 0; i < 40 && !events.stats().streamOpen; i += 1) {
      await wait(250);
    }
    // Give the server a moment to start the cursor before mutating.
    await wait(1500);
    if (!events.stats().streamOpen) {
      console.warn(
        'AVISO: change stream indisponível (sem replica set?); teste pulado.'
      );
    } else {
      await ledger.createLedgerEntry(
        A,
        nar,
        {
          kind: 'xp',
          reason: 'teste de evento',
          recipients: [{ playerId: String(player._id), xp: 10 }],
        },
        { forumPostId: 778 }
      );
      await wait(2500);
      assert.equal(hits.a, 1, 'topic A notified once (coalesced)');
      assert.equal(hits.b, 0, 'topic B untouched');
      console.log('  ok  ledger mutation fires only its own topic');
    }
    offA();
    offB();
  } catch (error) {
    console.error('FAIL', error);
    code = 1;
  }
  await finish(code);
}
void main();
