/**
 * Players without a sheet, against the REAL database, test data only: topics
 * 990000000+, sheets `zz-watch-test-*` and accounts `zz-watch-*`, removed
 * before and after. Nothing is sent: no alert channel, no dispatcher.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import type { Types } from 'mongoose';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC = 990000700;
const NAR = 987680000;
const U1 = 987680001;
const U2 = 987680002;

let passed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};
const reject = (fn: () => Promise<unknown>, status: number) =>
  assert.rejects(fn, (e: { status?: number }) => e.status === status);

const narrator = {
  username: 'zz-watch-nar',
  forumUserId: NAR,
  role: 'narrator',
};
const stranger = { username: 'zz-watch-x', forumUserId: U2, role: 'viewer' };

async function main() {
  const { connectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: User } = await import('../db/users/users');
  const svc = await import('../services/adventure.service');
  const watch = await import('../services/adventureWatchers.service');
  const alerts = await import('../services/adventureAlerts.service');
  const channels = await import('../services/alertChannels.service');
  const post = await import('../services/adventurePostWatch.service');

  const cleanup = async () => {
    await Adventure.deleteMany({ forumTopicId: TOPIC });
    await Player.deleteMany({ slug: /^zz-watch-test-/ });
    await User.deleteMany({ username: /^zz-watch-/ });
  };

  const loadAlertAdventure = async () =>
    (await Adventure.findOne({ forumTopicId: TOPIC })
      .select(alerts.ALERT_ADVENTURE_FIELDS)
      .lean()) as unknown as Parameters<typeof alerts.buildAdventureAlerts>[0];

  try {
    await cleanup();
    for (const [forumUserId, username] of [
      [NAR, 'zz-watch-nar'],
      [U1, 'zz-watch-um'],
      [U2, 'zz-watch-dois'],
    ] as const) {
      await User.create({ forumUserId, username, provider: 'forum' });
    }
    await Adventure.create({
      forumTopicId: TOPIC,
      narratorForumUserId: NAR,
      narratorUsername: 'zz-watch-nar',
      participants: [],
    });

    await test('search: editors only, no narrator, only public fields', async () => {
      await reject(() => watch.searchPlayers(TOPIC, stranger, 'zz-watch'), 403);
      assert.deepEqual(await watch.searchPlayers(TOPIC, narrator, 'z'), []);
      const found = await watch.searchPlayers(TOPIC, narrator, 'zz-watch-');
      assert.deepEqual(found, [
        { forumUserId: U2, name: 'zz-watch-dois' },
        { forumUserId: U1, name: 'zz-watch-um' },
      ]);
    });

    await test('add: server name, no narrator, no duplicate, no unknown', async () => {
      await reject(() => watch.addWatcher(TOPIC, U1, stranger), 403);
      await reject(() => watch.addWatcher(TOPIC, NAR, narrator), 403);
      await reject(() => watch.addWatcher(TOPIC, 987689999, narrator), 404);
      const view = await watch.addWatcher(TOPIC, U1, narrator);
      assert.equal(view.watchers[0].username, 'zz-watch-um');
      assert.equal(view.participants.length, 0);
      await reject(() => watch.addWatcher(TOPIC, U1, narrator), 409);
    });

    await test('add many: all in one write, or none', async () => {
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { watchers: [] } }
      );
      await reject(
        () => watch.addWatchers(TOPIC, [U1, 987689999], narrator),
        404
      );
      await reject(() => watch.addWatchers(TOPIC, [U1, NAR], narrator), 403);
      await reject(() => watch.addWatchers(TOPIC, [], narrator), 404);
      const view = await watch.addWatchers(TOPIC, [U1, U2, U1], narrator);
      assert.deepEqual(
        view.watchers.map((w) => w.forumUserId),
        [U1, U2]
      );
      await reject(() => watch.addWatchers(TOPIC, [U2], narrator), 409);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $pull: { watchers: { forumUserId: U2 } } }
      );
    });

    await test('alerts and post watch count the watcher', async () => {
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        {
          $set: {
            postWatch: {
              lastPostId: 10,
              postCount: 1,
              pageSize: 25,
              roundPostId: 10,
              postedUserIds: [],
              posters: [],
              readAt: new Date(),
            },
          },
        },
        { timestamps: false }
      );
      const state = await alerts.getAlertStateForUser(U1);
      assert.equal(state.live, true);
      assert.deepEqual(state.alerts.map((a) => a.kind).sort(), [
        'lastPlayer',
        'narratorPosted',
      ]);
      const ctx = await post.loadPostWatchContext(TOPIC);
      assert.equal(ctx?.participants[0].ownerForumUserId, U1);
      assert.equal(ctx?.userNames[0].username, 'zz-watch-um');
    });

    await test('finish refuses an adventure with watchers only', async () => {
      await reject(
        () =>
          svc.finishAdventure(TOPIC, narrator, {
            xpAll: 10,
            ledgerSeal: '',
          }),
        409
      );
    });

    await test('a sheet of the same owner replaces the watcher, same entry key', async () => {
      const before = await loadAlertAdventure();
      const key = channels.entryKey(before, U1, new Map());
      const sheet = (await Player.create({
        slug: `zz-watch-test-${Date.now()}`,
        name: 'Teste',
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: U1,
        ownerUsername: 'zz-watch-um',
        status: 'approved',
      })) as unknown as { _id: Types.ObjectId };
      const view = await svc.addParticipant(TOPIC, String(sheet._id), narrator);
      assert.equal(view.watchers.length, 0);
      assert.equal(view.participants.length, 1);
      const after = await loadAlertAdventure();
      const sheets = await alerts.loadAlertSheets([after]);
      assert.equal(channels.entryKey(after, U1, sheets), key);
      await reject(() => watch.addWatcher(TOPIC, U1, narrator), 409);
    });

    await test('remove; a finished adventure refuses changes', async () => {
      await watch.addWatcher(TOPIC, U2, narrator);
      const view = await watch.removeWatcher(TOPIC, U2, narrator);
      assert.equal(view.watchers.length, 0);
      await reject(() => watch.removeWatcher(TOPIC, U2, narrator), 404);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { status: 'finished' } }
      );
      await reject(() => watch.addWatcher(TOPIC, U2, narrator), 409);
      await reject(() => watch.removeWatcher(TOPIC, U2, narrator), 409);
    });
  } finally {
    await cleanup();
  }
  console.log(`${passed} passed`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
