/**
 * Device queries against the REAL database. Only forum users 987672xxx and
 * `zz-` data, all removed; no dispatcher, nothing is sent. `ALLOW_DB_TESTS=1`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const USERS = [987672101, 987672102];

async function main() {
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  const { default: Channel } =
    await import('../db/alertChannels/alertChannels');
  const { default: Delivery } =
    await import('../db/alertDeliveries/alertDeliveries');
  const { default: Pairing } =
    await import('../db/alertPairings/alertPairings');
  const channels = await import('../services/alertChannels.service');
  const obsidian = await import('../services/alertObsidian.service');

  const cleanup = async () => {
    await Channel.deleteMany({ forumUserId: { $in: USERS } });
    await Delivery.deleteMany({ forumUserId: { $in: USERS } });
    await Pairing.deleteMany({ forumUserId: { $in: USERS } });
  };

  let failed = false;
  try {
    await cleanup();
    const { code } = await channels.createPairing(USERS[0]);
    assert.equal(await channels.consumePairing(code.toLowerCase()), USERS[0]);
    assert.equal(await channels.consumePairing(code), null);

    const a = await channels.createObsidianChannel(USERS[0], 'zz-a');
    const b = await channels.createObsidianChannel(USERS[1], 'zz-b');
    await channels.createObsidianChannel(USERS[0], 'zz-c');
    await channels.createObsidianChannel(USERS[0], 'zz-d');
    await assert.rejects(channels.createObsidianChannel(USERS[0], 'zz-e'), {
      code: 'limit',
    });
    const tokenHash = a.channel.obsidian!.tokenHash;
    assert.notEqual(tokenHash, a.token);
    assert.equal(
      await obsidian.getDeviceStatus(a.channel._id, tokenHash),
      'active'
    );

    const payload = {
      kind: 'playerPosted' as const,
      topicId: 990000901,
      topicTitle: 'zz-obsidian',
      path: '/t990000901-#2',
      actorName: 'Caine',
      postId: 2,
      roundPostId: 1,
    };
    const add = (key: string, expiresIn: number) =>
      Delivery.create({
        channelId: a.channel._id,
        forumUserId: USERS[0],
        alertKey: key,
        kind: payload.kind,
        topicId: payload.topicId,
        payload,
        state: 'pending',
        attempts: 0,
        expiresAt: new Date(Date.now() + expiresIn),
      });
    const live = await add('zz-live', 60_000);
    await add('zz-expired', -1000);

    const list = await obsidian.listDeviceAlerts(a.channel._id, []);
    assert.deepEqual(
      list.map((i) => [i.key, i.text]),
      [['zz-live', 'Caine postou']]
    );
    const id = String(live._id);
    assert.deepEqual(await obsidian.listDeviceAlerts(a.channel._id, [id]), []);

    // Another device cannot acknowledge it.
    await channels.ackDeliveries(b.channel._id, [id]);
    assert.equal((await Delivery.findById(id))!.state, 'pending');
    await channels.ackDeliveries(a.channel._id, [id]);
    assert.equal((await Delivery.findById(id))!.state, 'sent');

    await channels.removeChannel(USERS[0], String(a.channel._id));
    assert.equal(
      await obsidian.getDeviceStatus(a.channel._id, tokenHash),
      null
    );
    assert.equal(await channels.findObsidianChannel(a.token), null);
    console.log('  ok  obsidian device queries');
  } catch (error) {
    failed = true;
    console.error('FAIL', error);
  } finally {
    await cleanup();
    await disconnectDB();
  }
  process.exit(failed ? 1 : 0);
}

void main();
