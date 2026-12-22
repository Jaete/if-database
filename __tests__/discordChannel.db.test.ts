/**
 * Linking and relinking against the REAL database. Only forum
 * user 987672101, removed at the end. `ALLOW_DB_TESTS=1`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const USER = 987672101;

async function main() {
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  const { default: Channel } =
    await import('../db/alertChannels/alertChannels');
  const { default: Delivery } =
    await import('../db/alertDeliveries/alertDeliveries');
  const service = await import('../services/alertChannels.service');
  const cleanup = async () => {
    await Channel.deleteMany({ forumUserId: USER });
    await Delivery.deleteMany({ forumUserId: USER });
  };
  const discord = (n: string) => ({
    userId: n,
    username: `zz-${n}`,
  });
  const read = async (id: string) => service.ownChannel(USER, id);

  try {
    await cleanup();
    const first = await service.connectDiscordChannel(USER, discord('1'));
    const id = String(first._id);
    assert.equal(first.status, 'active');
    assert.equal(first.kinds.length, 4);

    await service.updateChannelPreferences(USER, id, { kinds: ['allPosted'] });
    await service.pauseChannel(USER, id);

    const again = await service.connectDiscordChannel(USER, discord('2'));
    assert.equal(String(again._id), id);
    assert.equal(again.status, 'active');
    assert.equal(again.discord?.userId, '2');
    assert.deepEqual([...again.kinds], ['allPosted']);
    assert.equal((await read(id)).status, 'active');

    await assert.rejects(service.ownChannel(USER + 1, id), {
      code: 'not-found',
    });
    console.log('ok - discord channel link and relink');
  } finally {
    await cleanup();
    await disconnectDB();
  }
}

main().catch((error: unknown) => {
  console.error('FAIL', (error as Error).message);
  process.exit(1);
});
