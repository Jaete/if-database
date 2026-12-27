/**
 * Dispatcher and channels against the REAL database, with a fake channel and no
 * network. Only topics 990000900+, forum users 987671xxx and `zz-adv-test-*`
 * sheets, all removed. `ALLOW_DB_TESTS=1`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import type { Types } from 'mongoose';
import type {
  AlertSendResult,
  IAlertAdapter,
  IAlertBroadcast,
  IAlertMessage,
} from '../lib/alertChannels/types';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const TOPIC = 990000900;
const FEED = 'zz-test';
const NAR = 987671100;
const U1 = 987671101;
const U2 = 987671102;
const U3 = 987671103;
const USERS = [NAR, U1, U2, U3];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failed = 0;

async function main() {
  const { connectDB, disconnectDB } = await import('../lib/db');
  await connectDB();
  const { default: Adventure } = await import('../db/adventures/adventures');
  const { default: Player } = await import('../db/players/players');
  const { default: Channel } =
    await import('../db/alertChannels/alertChannels');
  const { default: Delivery } =
    await import('../db/alertDeliveries/alertDeliveries');
  const { default: Pairing } =
    await import('../db/alertPairings/alertPairings');
  const { default: Feed } = await import('../db/alertFeeds/alertFeeds');
  const { FEED_GAP_MS } = await import('../services/alertFeed.service');
  const channels = await import('../services/alertChannels.service');
  const { createAlertDispatcher } =
    await import('../services/alertDispatcher.service');

  const cleanup = async () => {
    await Adventure.deleteMany({ forumTopicId: TOPIC });
    await Player.deleteMany({ slug: /^zz-adv-test-alert-/ });
    await Channel.deleteMany({ forumUserId: { $in: USERS } });
    await Delivery.deleteMany({ forumUserId: { $in: USERS } });
    await Pairing.deleteMany({ forumUserId: { $in: USERS } });
    await Feed.deleteMany({ name: FEED });
    await Delivery.deleteMany({ topicId: TOPIC });
  };

  const sent: { user: number; message: IAlertMessage }[] = [];
  let behave: () => Promise<AlertSendResult> = async () => 'sent';
  const posts: IAlertBroadcast[] = [];
  const group: IAlertAdapter = {
    type: 'discord',
    async broadcast(message) {
      const result = await behave();
      if (result === 'sent') posts.push(message);
      return result;
    },
  };
  // The per-person channel: Obsidian's shape.
  const fake = {
    type: 'obsidian' as const,
    async send(
      channel: Parameters<NonNullable<IAlertAdapter['send']>>[0],
      message: IAlertMessage
    ): Promise<AlertSendResult> {
      const result = await behave();
      if (result === 'sent') {
        sent.push({ user: channel.forumUserId, message });
      }
      return result;
    },
  };
  const make = (extra: object = {}) =>
    createAlertDispatcher({
      adapters: new Map<'discord' | 'obsidian', IAlertAdapter>([
        ['discord', group],
        ['obsidian', fake],
      ]),
      channelScope: { forumUserId: { $in: USERS } },
      feedName: FEED,
      feedTopic: (id: number) => id === TOPIC,
      listTopicIds: async () => [TOPIC],
      backoffMs: [20, 20, 20],
      ...extra,
    });
  const open: ReturnType<typeof make>[] = [];
  const dispatcher = (extra: object = {}) => {
    const d = make(extra);
    open.push(d);
    return d;
  };
  const texts = (user: number) =>
    sent.filter((s) => s.user === user).map((s) => s.message.text);

  const sheetIds: Types.ObjectId[] = [];
  /** Adventure already read, with no round yet, and three players. */
  const reset = async () => {
    for (const d of open.splice(0)) d.stop();
    await cleanup();
    sent.length = 0;
    posts.length = 0;
    sheetIds.length = 0;
    behave = async () => 'sent';
    for (const owner of [U1, U2, U3]) {
      const p = await Player.create({
        slug: `zz-adv-test-alert-${owner}-${Date.now()}`,
        name: 'Teste',
        race: 'Humano',
        gender: 'x',
        class: 'Teste',
        level: 1,
        experience: { current: 0, nextLevel: 0 },
        ownerForumUserId: owner,
        ownerUsername: `dono${owner}`,
        status: 'approved',
      });
      sheetIds.push(p._id as Types.ObjectId);
    }
    await Adventure.create({
      forumTopicId: TOPIC,
      topicTitle: 'zz-adv-test-alert',
      narratorForumUserId: NAR,
      narratorUsername: 'Nocturne',
      status: 'active',
      participants: sheetIds.map((playerId) => ({
        playerId,
        addedAt: new Date(),
        addedByForumUserId: NAR,
      })),
    });
    await watch(50);
    // `watch(50)` opens no round for whoever subscribes now.
    await Adventure.updateOne(
      { forumTopicId: TOPIC },
      { $set: { 'postWatch.roundPostId': null } },
      { timestamps: false }
    );
  };
  const unread = () =>
    Adventure.updateOne({ forumTopicId: TOPIC }, { $unset: { postWatch: '' } });
  const NAMES: Record<number, string> = { [U1]: 'Caine', [U2]: 'Fulano' };
  const watch = (roundPostId: number, posts: [number, number][] = []) =>
    Adventure.updateOne(
      { forumTopicId: TOPIC },
      {
        $set: {
          postWatch: {
            lastPostId: Math.max(roundPostId, ...posts.map((p) => p[1])),
            postCount: 1,
            pageSize: 25,
            roundPostId,
            postedUserIds: posts.map((p) => p[0]),
            posters: posts.map(([userId, postId]) => ({
              userId,
              postId,
              name: NAMES[userId] ?? 'X',
            })),
            readAt: new Date(),
          },
        },
      },
      { timestamps: false }
    );
  const subscribe = async (user: number) =>
    (await channels.createObsidianChannel(user, 'zz')).channel;
  const link = (user: number, discordId = `${user}`) =>
    channels.createDiscordChannel(user, {
      userId: discordId,
      username: 'zz',
    });

  const test = async (name: string, fn: () => Promise<void>) => {
    try {
      await reset();
      await fn();
      console.log(`  ok  ${name}`);
    } catch (e) {
      failed += 1;
      console.error(`FAIL  ${name}\n`, e);
    }
  };

  try {
    await test('baseline: a new subscriber only gets what is new', async () => {
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await subscribe(U3);
      const d = dispatcher();
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0);
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(texts(U3), ['O narrador Nocturne postou']);
    });

    await test('grouped into one message naming everyone', async () => {
      await subscribe(U3);
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await dispatcher().dispatchTopic(TOPIC);
      assert.deepEqual(texts(U3), [
        'Caine, Fulano e o narrador Nocturne postaram. Só falta você!',
      ]);
    });

    await test('lastPlayer names people already announced', async () => {
      await subscribe(U3);
      const d = dispatcher();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(texts(U3), [
        'O narrador Nocturne postou',
        'Caine postou',
        'Caine, Fulano e o narrador Nocturne postaram. Só falta você!',
      ]);
    });

    await test('repeated events and two dispatchers: once', async () => {
      await subscribe(U3);
      await watch(100);
      const a = dispatcher();
      const b = dispatcher();
      await Promise.all([a, b, a, b].map((d) => d.dispatchTopic(TOPIC)));
      await a.sweep();
      assert.equal(sent.length, 1);
    });

    await test('crash mid-send: held by the lease, then sent once', async () => {
      await subscribe(U3);
      await watch(100);
      behave = () => new Promise<AlertSendResult>(() => undefined);
      // Never settles, like a process that died while sending.
      const dead = dispatcher({ leaseMs: 1500, sendTimeoutMs: 60_000 });
      void dead.dispatchTopic(TOPIC);
      for (let i = 0; i < 50; i += 1) {
        if (await Delivery.exists({ forumUserId: U3, state: 'sending' })) break;
        await wait(100);
      }
      dead.stop();
      behave = async () => 'sent';
      const next = dispatcher();
      await next.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0, 'lease still held');
      await wait(3000);
      assert.equal(sent.length, 1);
      await next.dispatchTopic(TOPIC);
      assert.equal(sent.length, 1);
    });

    await test('deleted post and expired records do not resend', async () => {
      await subscribe(U3);
      const d = dispatcher();
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      await watch(200, [
        [U1, 210],
        [U2, 220],
      ]);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 2);
      await Delivery.deleteMany({ forumUserId: U3 });
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 2, 'stalled round past the TTL');
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 2, 'older post came back');
    });

    await test('participants and narrator changes are covered', async () => {
      await subscribe(U3);
      const d = dispatcher();
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $pull: { participants: { playerId: sheetIds[1] } } }
      );
      await d.dispatchTopic(TOPIC);
      assert.equal(
        texts(U3)[1],
        'Caine e o narrador Nocturne postaram. Só falta você!'
      );
      await subscribe(U1);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { narratorForumUserId: U2, narratorUsername: 'Outro' } }
      );
      await watch(300);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(texts(U1), ['O narrador Outro postou']);
    });

    await test('disabled kinds and muted topic stay quiet', async () => {
      const c = await subscribe(U3);
      const id = String(c._id);
      await channels.updateChannelPreferences(U3, id, {
        kinds: ['lastPlayer'],
      });
      const d = dispatcher();
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0);
      await channels.updateChannelPreferences(U3, id, {
        kinds: ['lastPlayer', 'playerPosted', 'narratorPosted'],
        mutedTopicIds: [TOPIC],
      });
      await watch(200);
      await d.dispatchTopic(TOPIC);
      await channels.updateChannelPreferences(U3, id, { mutedTopicIds: [] });
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0, 'nothing old after unmuting');
    });

    await test('pause, resume and remove', async () => {
      const c = await subscribe(U3);
      const id = String(c._id);
      await channels.pauseChannel(U3, id);
      const d = dispatcher();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await channels.resumeChannel(U3, id);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0);
      await assert.rejects(channels.removeChannel(U1, id));
      await channels.removeChannel(U3, id);
      assert.equal(await Delivery.countDocuments({ channelId: c._id }), 0);
    });

    await test('a throwing channel is retried 4 times and nothing escapes', async () => {
      await subscribe(U3);
      await watch(100);
      let calls = 0;
      behave = async () => {
        calls += 1;
        throw Object.assign(new Error('secret'), { code: 'EBOOM' });
      };
      await dispatcher().dispatchTopic(TOPIC);
      for (let i = 0; i < 100; i += 1) {
        if (await Delivery.exists({ forumUserId: U3, state: 'failed' })) break;
        await wait(100);
      }
      assert.equal(calls, 4);
      const c = await Channel.findOne({ forumUserId: U3 }).lean();
      assert.equal(c!.lastError, 'EBOOM');
    });

    await test('a hanging channel times out; another one still gets it', async () => {
      await subscribe(U3);
      await subscribe(U1);
      await watch(100);
      const adapter: IAlertAdapter = {
        type: 'obsidian',
        send: (channel, message) =>
          channel.forumUserId === U3
            ? new Promise<AlertSendResult>(() => undefined)
            : fake.send(channel, message),
      };
      const d = dispatcher({
        adapters: new Map([['obsidian', adapter]]),
        sendTimeoutMs: 100,
        backoffMs: [60_000, 60_000, 60_000],
      });
      await d.dispatchTopic(TOPIC);
      assert.equal(texts(U1).length, 1);
      const pending = await Delivery.findOne({ forumUserId: U3 }).lean();
      assert.equal(pending!.state, 'pending');
    });

    await test('deferred stays for the device to fetch', async () => {
      await subscribe(U3);
      await watch(100);
      behave = async () => 'deferred';
      await dispatcher().dispatchTopic(TOPIC);
      const c = (await Channel.findOne({ forumUserId: U3 }).lean())!;
      const inbox = await channels.listPendingDeliveries(c._id);
      assert.equal(inbox.length, 1);
      await channels.ackDeliveries(c._id, [inbox[0].id]);
      assert.equal((await channels.listPendingDeliveries(c._id)).length, 0);
    });

    await test('nothing older than the subscription, unread topic', async () => {
      await unread();
      await subscribe(U3);
      const d = dispatcher();
      await d.dispatchTopic(TOPIC);
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0, 'first read is only a baseline');
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(texts(U3), ['O narrador Nocturne postou']);
    });

    await test('a topic never read is read before anyone posts', async () => {
      await unread();
      const asked: number[] = [];
      const d = dispatcher({ requestRead: (id: number) => asked.push(id) });
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(asked, [TOPIC]);
      await watch(100);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(asked, [TOPIC], 'once read, not asked again');
    });

    await test('nothing older than the entry in the adventure', async () => {
      await watch(100, [[U1, 110]]);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $pull: { participants: { playerId: sheetIds[2] } } }
      );
      await subscribe(U3);
      const d = dispatcher();
      await d.dispatchTopic(TOPIC);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        {
          $push: {
            participants: {
              playerId: sheetIds[2],
              addedAt: new Date(),
              addedByForumUserId: NAR,
            },
          },
        }
      );
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 0);
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 1);
    });

    await test('a reopened adventure starts over', async () => {
      await subscribe(U3);
      const d = dispatcher();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await Adventure.collection.updateOne(
        { forumTopicId: TOPIC },
        { $push: { rounds: { round: 1 } } as never }
      );
      await unread();
      await d.dispatchTopic(TOPIC);
      // Posted while it was closed.
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.equal(sent.length, 1);
    });

    /** A dispatcher that already made the first read of the topic. */
    const primed = async (extra: object = {}) => {
      const d = dispatcher(extra);
      await d.dispatchTopic(TOPIC);
      return d;
    };

    await test('discord: one message, mentioning who is concerned', async () => {
      await link(U1);
      await link(U3);
      await link(NAR);
      const d = await primed();
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await d.dispatchTopic(TOPIC);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 1);
      assert.deepEqual([...posts[0].mentions].sort(), [
        `${NAR}`,
        `${U1}`,
        `${U3}`,
      ]);
      assert.equal(
        posts[0].sentence,
        'Caine, Fulano e o narrador Nocturne postaram'
      );
      assert.equal(posts[0].state?.kind, 'lastPlayer');
      assert.equal(posts[0].state?.userId, `${U3}`);
    });

    await test('discord: posted with nobody connected, once', async () => {
      const d = await primed();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      await Promise.all([d, dispatcher()].map((x) => x.dispatchTopic(TOPIC)));
      assert.deepEqual(
        posts.map((p) => [p.sentence, p.mentions.length]),
        [
          ['o narrador Nocturne postou', 0],
          ['Caine postou', 0],
        ]
      );
    });

    await test('discord: the first read announces nothing', async () => {
      await watch(100, [[U1, 110]]);
      const d = await primed();
      await dispatcher().sweep();
      assert.equal(posts.length, 0);
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 1);
      assert.equal(posts[0].state?.kind, 'lastPlayer');
    });

    await test('discord: after a long silence, starts over', async () => {
      const d = await primed();
      const past = new Date(Date.now() - FEED_GAP_MS - 60_000);
      await Feed.updateMany(
        { name: FEED },
        { $set: { aliveAt: past, resetAt: past, seenAt: past } }
      );
      await watch(100, [[U1, 110]]);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 0);
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 1);
    });

    await test('discord: a reopened adventure starts over', async () => {
      const d = await primed();
      await Adventure.collection.updateOne(
        { forumTopicId: TOPIC },
        { $push: { rounds: { round: 1 } } as never }
      );
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 0);
    });

    await test('discord: missing not linked, same account twice', async () => {
      await link(U1, '555');
      await link(U2, '555');
      const d = await primed();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(posts[0].mentions, ['555']);
      await watch(100, [
        [U1, 110],
        [U2, 120],
      ]);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts[1].state?.userId, undefined);
      assert.ok(posts[1].state?.name?.startsWith('dono'));
    });

    await test('discord: who left is not mentioned on a retry', async () => {
      await link(U3);
      const d = await primed();
      await watch(100);
      behave = async () => 'deferred';
      await d.dispatchTopic(TOPIC);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $pull: { participants: { playerId: sheetIds[2] } } }
      );
      behave = async () => 'sent';
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 1);
      assert.deepEqual(posts[0].mentions, []);
    });

    await test('discord: muted or paused only drops the mention', async () => {
      const c = await link(U3);
      await channels.updateChannelPreferences(U3, String(c._id), {
        mutedTopicIds: [TOPIC],
      });
      const d = await primed();
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await channels.updateChannelPreferences(U3, String(c._id), {
        mutedTopicIds: [],
      });
      await channels.pauseChannel(U3, String(c._id));
      await watch(200);
      await d.dispatchTopic(TOPIC);
      assert.deepEqual(
        posts.map((p) => p.mentions),
        [[], []]
      );
    });

    await test('discord: a retry keeps the key', async () => {
      await link(U3);
      const keys: string[] = [];
      const d = await primed({
        adapters: new Map([
          [
            'discord',
            {
              type: 'discord',
              broadcast: (message: IAlertBroadcast) => {
                keys.push(message.dedupeKey);
                return behave();
              },
            },
          ],
        ]),
        backoffMs: [200, 200, 200],
      });
      behave = async () => ({ retry: true, code: 'discord-502' });
      await watch(100);
      await d.dispatchTopic(TOPIC);
      behave = async () => 'sent';
      await wait(1500);
      assert.equal(keys.length, 2);
      assert.equal(keys[0], keys[1]);
      assert.equal(
        await Delivery.countDocuments({ topicId: TOPIC, state: 'sent' }),
        1
      );
    });

    await test('discord: an old send of unknown outcome is dropped', async () => {
      const d = await primed();
      behave = async () => 'deferred';
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await Delivery.updateMany(
        { topicId: TOPIC, state: 'pending' },
        { state: 'sending', leaseUntil: new Date(Date.now() - 10 * 60_000) }
      );
      behave = async () => 'sent';
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 0);
      assert.equal(
        await Delivery.countDocuments({ topicId: TOPIC, state: 'failed' }),
        1
      );
    });

    await test('discord: news held too long is not sent', async () => {
      const d = await primed({ feedMaxAgeMs: 200 });
      behave = async () => 'deferred';
      await watch(100);
      await d.dispatchTopic(TOPIC);
      await wait(400);
      behave = async () => 'sent';
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 0);
    });

    const stamped = (postId: number, time: string, rev?: number) =>
      Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { 'postWatch.stamps': [{ postId, time, rev }] } },
        { timestamps: false }
      );

    await test('repost under a reused id is announced once more', async () => {
      await link(U3);
      await subscribe(U1);
      const d = await primed();
      await watch(100);
      await stamped(100, '10:00');
      await d.dispatchTopic(TOPIC);
      assert.deepEqual([posts.length, sent.length], [1, 1]);
      await watch(100);
      await stamped(100, '10:30', 1);
      await d.dispatchTopic(TOPIC);
      await d.dispatchTopic(TOPIC);
      await dispatcher().sweep();
      assert.deepEqual([posts.length, sent.length], [2, 2]);
      assert.equal(posts[1].sentence, 'o narrador Nocturne postou');
      assert.deepEqual(posts[1].mentions, [`${U3}`]);
      // A feed that starts over must not take the repost for news.
      const past = new Date(Date.now() - FEED_GAP_MS - 60_000);
      await Feed.updateMany(
        { name: FEED },
        { $set: { aliveAt: past, resetAt: past, seenAt: past } }
      );
      await Delivery.deleteMany({ topicId: TOPIC, forumUserId: 0 });
      await d.dispatchTopic(TOPIC);
      await d.dispatchTopic(TOPIC);
      assert.equal(posts.length, 2);
    });

    const registered = async (postCount: number, lastAuthor: string) => {
      await unread();
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { startNotice: true } },
        { timestamps: false }
      );
      await watch(50);
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        {
          $set: {
            'postWatch.postCount': postCount,
            'postWatch.lastAuthor': lastAuthor,
          },
        },
        { timestamps: false }
      );
    };
    const owes = async () =>
      (await Adventure.findOne({ forumTopicId: TOPIC }).lean())!.startNotice;

    await test('adventure started: one post, once', async () => {
      await link(U1);
      await link(NAR);
      await subscribe(U3);
      await registered(1, 'Nocturne');
      const d = dispatcher({ startNoticeDelayMs: 0 });
      await d.dispatchTopic(TOPIC);
      await d.dispatchTopic(TOPIC);
      await dispatcher({ startNoticeDelayMs: 0 }).sweep();
      assert.equal(posts.length, 1);
      assert.deepEqual(posts[0].started, {});
      assert.deepEqual(posts[0].mentions, [`${U1}`]);
      assert.equal(posts[0].path, `/t${TOPIC}-#50`);
      assert.equal(sent.length, 0, 'shared channel only');
      assert.equal(await owes(), undefined);
    });

    await test('adventure started late: says who posted last', async () => {
      await registered(4, 'Caine');
      await dispatcher({ startNoticeDelayMs: 0 }).dispatchTopic(TOPIC);
      assert.deepEqual(
        posts.map((p) => p.started),
        [{ lastAuthor: 'Caine' }]
      );
    });

    await test('adventure started: waits for the party', async () => {
      await link(U1);
      await registered(1, 'Nocturne');
      await dispatcher({ startNoticeDelayMs: 1500 }).dispatchTopic(TOPIC);
      assert.equal(posts.length, 0);
      await wait(5000);
      assert.equal(posts.length, 1);
    });

    await test('no start message for an unreadable or old adventure', async () => {
      await registered(1, 'Nocturne');
      await Adventure.updateOne(
        { forumTopicId: TOPIC },
        { $set: { 'postWatch.problem': 'login' } },
        { timestamps: false }
      );
      const d = dispatcher({ startNoticeDelayMs: 0 });
      await d.dispatchTopic(TOPIC);
      assert.equal(await owes(), undefined);
      await registered(1, 'Nocturne');
      await Adventure.collection.updateOne(
        { forumTopicId: TOPIC },
        { $set: { createdAt: new Date(Date.now() - 2 * 60 * 60_000) } }
      );
      await d.dispatchTopic(TOPIC);
      assert.equal(await owes(), undefined);
      assert.equal(posts.length, 0);
    });

    await test('limits, device token and single-use pairing', async () => {
      await link(U3);
      await assert.rejects(link(U3), { code: 'limit' });
      let token = '';
      for (let i = 0; i < 3; i += 1) {
        ({ token } = await channels.createObsidianChannel(U3, `pc ${i}`));
      }
      await assert.rejects(channels.createObsidianChannel(U3, 'x'), {
        code: 'limit',
      });
      assert.ok(await channels.findObsidianChannel(token));
      assert.equal(await channels.findObsidianChannel('nope'), null);
      const list = await channels.listChannels(U3);
      assert.ok(!JSON.stringify(list).includes('tokenHash'));
      const { code } = await channels.createPairing(U3);
      assert.equal(await channels.consumePairing(code.toLowerCase()), U3);
      assert.equal(await channels.consumePairing(code), null);
      const old = await channels.createPairing(U3);
      await Pairing.updateMany({ forumUserId: U3 }, { expiresAt: new Date(0) });
      assert.equal(await channels.consumePairing(old.code), null);
    });
  } finally {
    for (const d of open.splice(0)) d.stop();
    await wait(200);
    await cleanup();
    const left =
      (await Adventure.countDocuments({ forumTopicId: TOPIC })) +
      (await Player.countDocuments({ slug: /^zz-adv-test-alert-/ })) +
      (await Channel.countDocuments({ forumUserId: { $in: USERS } })) +
      (await Delivery.countDocuments({ forumUserId: { $in: USERS } })) +
      (await Delivery.countDocuments({ topicId: TOPIC })) +
      (await Feed.countDocuments({ name: FEED })) +
      (await Pairing.countDocuments({ forumUserId: { $in: USERS } }));
    console.log(`  resíduo: ${left}`);
    if (left) failed += 1;
    await disconnectDB();
  }
  if (failed) process.exit(1);
  console.log('alertDispatcher: ok');
  process.exit(0);
}
void main();
