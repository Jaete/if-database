/** Alert texts and grouping, the all-topics stream and the shared builder. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Types } from 'mongoose';
import { createAdventureEvents } from '../lib/adventureEvents';
import {
  alertLabel,
  alertText,
  ALERT_TEXT,
  type IAlertPayload,
} from '../lib/alertText';
import { buildAdventureAlerts } from '../services/adventureAlerts.service';

let failed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const item = (
  kind: IAlertPayload['kind'],
  extra: Partial<IAlertPayload> = {}
): IAlertPayload => ({
  kind,
  topicId: 1,
  topicTitle: 't',
  path: '/t1-#1',
  postId: 10,
  roundPostId: 5,
  ...extra,
});

async function main() {
  await test('a failed database connection is not cached', async () => {
    process.env.MONGODB_CONNECTION = 'zz-invalid:';
    const { connectDB } = await import('../lib/db');
    await assert.rejects(connectDB());
    assert.equal(global.mongoose!.promise, null);
    await assert.rejects(connectDB());
  });

  await test('the dispatcher keeps trying to start', async () => {
    const { startAlertDispatcher } =
      await import('../services/alertDispatcher.service');
    const warn = console.warn;
    console.warn = () => {};
    let tries = 0;
    let started = 0;
    startAlertDispatcher({
      create: () => ({
        dispatchTopic: async () => {},
        sweep: async () => {},
        start: () => void (started += 1),
        stop: () => {},
      }),
      prepare: async () => {
        tries += 1;
        if (tries < 3) throw new Error('offline');
      },
      backoffMinMs: 5,
    });
    // The timers are unref'd, so this wait is what keeps the process up.
    await wait(100);
    console.warn = warn;
    globalThis.__ifdbAlertDispatcher = undefined;
    assert.equal(tries, 3);
    assert.equal(started, 1);
  });

  await test('single texts equal the forum script', () => {
    const file = '.forum-frontend/aventura-avisos.js';
    if (!existsSync(file)) return;
    const src = readFileSync(file, 'utf8');
    const literal = /var TEXT = (\{[^}]+\});/.exec(src)![1];
    const label = /var label = function \(a\) \{[\s\S]*?\n {2}\};/.exec(
      src
    )![0];
    const script = new Function(
      `var TEXT = ${literal}; ${label} return { TEXT: TEXT, label: label };`
    )() as {
      TEXT: Record<string, string>;
      label: (a: { kind: string; actor?: string }) => string;
    };
    assert.deepEqual(script.TEXT, ALERT_TEXT);
    for (const kind of Object.keys(ALERT_TEXT) as IAlertPayload['kind'][]) {
      for (const actor of ['', 'Caine']) {
        assert.equal(alertLabel(kind, actor), script.label({ kind, actor }));
      }
    }
  });

  await test('one post alert reads as in the bell', () => {
    for (const kind of ['playerPosted', 'narratorPosted'] as const) {
      for (const actorName of ['', 'Caine']) {
        assert.equal(
          alertText([item(kind, { actorName })]),
          alertLabel(kind, actorName)
        );
      }
    }
    assert.equal(alertText([item('allPosted')]), ALERT_TEXT.allPosted);
  });

  await test('lastPlayer names everyone of the round, narrator last', () => {
    const last = item('lastPlayer', {
      playerNames: ['Caine', 'Fulano'],
      narratorName: 'Nocturne',
    });
    const expected =
      'Caine, Fulano e o narrador Nocturne postaram. Só falta você!';
    assert.equal(alertText([last]), expected);
    assert.equal(
      alertText([
        item('narratorPosted', { actorName: 'Nocturne', postId: 5 }),
        item('playerPosted', { actorName: 'Fulano' }),
        last,
      ]),
      expected
    );
  });

  await test('grouping: posts, allPosted, superseded round, dirty names', () => {
    assert.equal(
      alertText([
        item('playerPosted', { actorName: 'Ana', postId: 11 }),
        item('playerPosted', { actorName: 'Bia', postId: 12 }),
      ]),
      'Ana e Bia postaram'
    );
    assert.equal(
      alertText([
        item('allPosted', { playerNames: ['Ana', '<b>'], narratorName: 'N' }),
      ]),
      'Ana e b postaram. Todos os jogadores já postaram'
    );
    assert.equal(
      alertText([
        item('lastPlayer', { playerNames: ['Ana'], narratorName: 'N' }),
        item('narratorPosted', {
          actorName: 'N',
          roundPostId: 20,
          postId: 20,
        }),
      ]),
      'O narrador N postou'
    );
  });

  await test('builder: every recipient, names of the round', () => {
    const ids = [new Types.ObjectId(), new Types.ObjectId()];
    const out = buildAdventureAlerts(
      {
        forumTopicId: 9,
        narratorForumUserId: 1,
        narratorUsername: 'N',
        participants: ids.map((playerId) => ({ playerId })),
        postWatch: {
          lastPostId: 30,
          postCount: 3,
          pageSize: 25,
          roundPostId: 20,
          postedUserIds: [2],
          posters: [{ userId: 2, name: 'Ana', postId: 30 }],
          readAt: new Date(),
        },
      },
      new Map(
        ids.map((_id, i) => [String(_id), { _id, ownerForumUserId: 2 + i }])
      )
    );
    const last = out.find((a) => a.alert.kind === 'lastPlayer')!;
    assert.equal(last.forUserId, 3);
    assert.equal(last.postId, 30);
    assert.deepEqual(last.playerNames, ['Ana']);
    assert.equal(last.alert.topicTitle, 'Tópico 9');
  });

  await test('subscribeAll: null on each (re)open, every topic, debounced', async () => {
    let handlers: Parameters<
      Parameters<typeof createAdventureEvents>[0]['source']['open']
    >[0];
    const events = createAdventureEvents({
      source: {
        async open(h) {
          handlers = h;
          return { close: () => undefined };
        },
      },
      debounceMs: 5,
      reconnectBaseMs: 5,
    });
    const seen: (number | null)[] = [];
    const off = events.subscribeAll((id) => seen.push(id))!;
    await wait(10);
    assert.deepEqual(seen, [null]);
    handlers!.onChange(7, 'posts');
    handlers!.onChange(7, 'data');
    handlers!.onChange(8, 'data');
    await wait(20);
    assert.deepEqual(seen.slice(1), [7, 8]);
    handlers!.onChange(null, 'data');
    assert.equal(seen.length, 4);
    handlers!.onEnd();
    await wait(30);
    assert.deepEqual(seen.slice(3), [null, null]);
    off();
    assert.equal(events.stats().total, 0);
    events.shutdown();
  });

  if (failed) process.exit(1);
  console.log('alertText: ok');
  process.exit(0);
}
void main();
