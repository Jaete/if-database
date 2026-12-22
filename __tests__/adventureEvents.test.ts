/**
 * lib/adventureEvents.ts without MongoDB: a fake change source drives the
 * emitter (coalescing, per-topic fan-out, subscriber limits, lazy open/close,
 * reconnect with resync). `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import {
  changeKind,
  createAdventureEvents,
  type AdventureChangeKind,
  type IChangeHandle,
  type IChangeSource,
} from '../lib/adventureEvents';

let failed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface IFake {
  source: IChangeSource;
  opens: number;
  closes: number;
  change: (topic: number | null, kind?: AdventureChangeKind) => void;
  end: (error?: unknown) => void;
  failNext: boolean;
}
const fake = (): IFake => {
  const f: IFake = {
    opens: 0,
    closes: 0,
    failNext: false,
    change: () => undefined,
    end: () => undefined,
    source: {
      async open({ onChange, onEnd }) {
        if (f.failNext) {
          f.failNext = false;
          throw new Error('no replica set');
        }
        f.opens += 1;
        f.change = (topic, kind = 'data') => onChange(topic, kind);
        f.end = onEnd;
        const handle: IChangeHandle = {
          close: () => {
            f.closes += 1;
          },
        };
        return handle;
      },
    },
  };
  return f;
};
const make = (f: IFake, extra = {}) =>
  createAdventureEvents({
    source: f.source,
    debounceMs: 20,
    closeDelayMs: 40,
    reconnectBaseMs: 20,
    reconnectMaxMs: 80,
    ...extra,
  });

const main = async () => {
  console.warn = () => undefined;

  await test('opens on the first subscriber, only one stream', async () => {
    const f = fake();
    const ev = make(f);
    assert.equal(f.opens, 0);
    const a = ev.subscribe(1, () => undefined)!;
    const b = ev.subscribe(2, () => undefined)!;
    await wait(5);
    assert.equal(f.opens, 1);
    assert.deepEqual(ev.stats(), { total: 2, topics: 2, streamOpen: true });
    a();
    b();
    ev.shutdown();
  });

  await test('event reaches only the topic, bursts are coalesced', async () => {
    const f = fake();
    const ev = make(f);
    const hits: Record<number, number> = { 1: 0, 2: 0 };
    ev.subscribe(1, () => (hits[1] += 1));
    ev.subscribe(1, () => (hits[1] += 1));
    ev.subscribe(2, () => (hits[2] += 1));
    await wait(5);
    for (let i = 0; i < 10; i += 1) f.change(1);
    f.change(99);
    await wait(60);
    assert.deepEqual(hits, { 1: 2, 2: 0 }, 'one burst: one call per listener');
    f.change(1);
    await wait(60);
    assert.equal(hits[1], 4, 'next burst fires again');
    f.change(null);
    await wait(60);
    assert.deepEqual(hits, { 1: 6, 2: 1 }, 'unknown topic notifies all');
    ev.shutdown();
  });

  await test('unsubscribe stops delivery; stream closes after the delay', async () => {
    const f = fake();
    const ev = make(f);
    let n = 0;
    const off = ev.subscribe(1, () => (n += 1))!;
    await wait(5);
    f.change(1);
    off();
    off();
    await wait(30);
    assert.equal(n, 0, 'pending debounce dropped');
    assert.equal(ev.stats().total, 0, 'double unsubscribe counts once');
    assert.equal(f.closes, 0, 'not closed yet');
    await wait(30);
    assert.equal(f.closes, 1);
    assert.equal(ev.stats().streamOpen, false);
    const again = ev.subscribe(1, () => undefined)!;
    await wait(5);
    assert.equal(f.opens, 2, 'reopens on demand');
    again();
    ev.shutdown();
  });

  await test('a new subscriber within the delay keeps the stream', async () => {
    const f = fake();
    const ev = make(f);
    ev.subscribe(1, () => undefined)!();
    await wait(10);
    const keep = ev.subscribe(1, () => undefined)!;
    await wait(80);
    assert.equal(f.closes, 0);
    assert.equal(f.opens, 1);
    keep();
    ev.shutdown();
  });

  await test('limits: total and per topic', async () => {
    const f = fake();
    const ev = make(f, { maxTotal: 3, maxPerTopic: 2 });
    assert.ok(ev.subscribe(1, () => undefined));
    assert.ok(ev.subscribe(1, () => undefined));
    assert.equal(
      ev.subscribe(1, () => undefined),
      null,
      'per topic'
    );
    const last = ev.subscribe(2, () => undefined);
    assert.ok(last);
    assert.equal(
      ev.subscribe(3, () => undefined),
      null,
      'total'
    );
    last!();
    assert.ok(
      ev.subscribe(3, () => undefined),
      'freed slot is reusable'
    );
    ev.shutdown();
  });

  await test('stream end reconnects with backoff and resyncs', async () => {
    const f = fake();
    const ev = make(f);
    let n = 0;
    ev.subscribe(1, () => (n += 1));
    await wait(5);
    f.end(new Error('boom'));
    assert.equal(f.closes, 1);
    await wait(40);
    assert.equal(f.opens, 2, 'reconnected');
    await wait(60);
    assert.equal(n, 1, 'subscribers told to read after the gap');
    ev.shutdown();
  });

  await test('open failures never throw and keep retrying', async () => {
    const f = fake();
    f.failNext = true;
    const ev = make(f);
    ev.subscribe(1, () => undefined);
    await wait(120);
    assert.equal(f.opens, 1);
    assert.equal(ev.stats().streamOpen, true);
    ev.shutdown();
  });

  await test('a throwing listener does not stop the others', async () => {
    const f = fake();
    const ev = make(f);
    let n = 0;
    ev.subscribe(1, () => {
      throw new Error('x');
    });
    ev.subscribe(1, () => (n += 1));
    await wait(5);
    f.change(1);
    await wait(50);
    assert.equal(n, 1);
    ev.shutdown();
  });

  await test('kind: a burst is posts only when every event was posts', async () => {
    const f = fake();
    const ev = make(f);
    const seen: string[] = [];
    ev.subscribe(1, (k) => seen.push(k));
    await wait(5);
    f.change(1, 'posts');
    f.change(1, 'posts');
    await wait(50);
    f.change(1, 'posts');
    f.change(1, 'data');
    f.change(1, 'posts');
    await wait(50);
    f.change(null);
    await wait(50);
    assert.deepEqual(seen, ['posts', 'data', 'data']);
    ev.shutdown();
  });

  await test('changeKind reads the update description', async () => {
    const upd = (updatedFields: object, removedFields: string[] = []) => ({
      operationType: 'update',
      updateDescription: { updatedFields, removedFields },
    });
    assert.equal(changeKind(upd({ postWatch: {} })), 'posts');
    assert.equal(
      changeKind(upd({ 'postWatch.postedUserIds': [1], postWatch: {} })),
      'posts'
    );
    assert.equal(changeKind(upd({}, ['postWatch'])), 'posts');
    assert.equal(changeKind(upd({ postWatch: {}, status: 'x' })), 'data');
    assert.equal(changeKind(upd({ updatedAt: 1, postWatch: {} })), 'data');
    assert.equal(changeKind(upd({})), 'data');
    assert.equal(changeKind({ operationType: 'insert' }), 'data');
    assert.equal(changeKind({ operationType: 'update' }), 'data');
    assert.equal(changeKind(null), 'data');
  });

  await test('subscribeUser: topics, kinds, dedupe per entry', async () => {
    const f = fake();
    const ev = make(f);
    const got: string[] = [];
    const off = ev.subscribeUser(7, [1, 2], (k) => got.push(k))!;
    await wait(5);
    assert.equal(f.opens, 1, 'opens the stream');
    f.change(1, 'posts');
    f.change(2, 'posts');
    f.change(3, 'data');
    await wait(50);
    assert.deepEqual(got, ['posts'], 'one call for a burst across its topics');
    f.change(2, 'data');
    await wait(50);
    f.change(null);
    await wait(50);
    assert.deepEqual(got, ['posts', 'data', 'data']);
    off();
    off();
    assert.equal(ev.stats().total, 0);
    ev.shutdown();
  });

  await test('subscribeUser: 4 per user, counts in total, not per topic', async () => {
    const f = fake();
    const ev = make(f, { maxTotal: 7, maxPerTopic: 1 });
    const offs = [1, 2, 3, 4].map((i) => ev.subscribeUser(9, [5], () => i));
    assert.ok(offs.every(Boolean), 'four allowed despite maxPerTopic 1');
    assert.equal(
      ev.subscribeUser(9, [5], () => undefined),
      null,
      'fifth'
    );
    assert.ok(
      ev.subscribeUser(10, [5], () => undefined),
      'other user'
    );
    assert.ok(
      ev.subscribe(5, () => undefined),
      'card still gets its slot'
    );
    assert.equal(ev.stats().total, 6);
    assert.ok(
      ev.subscribeUser(11, [], () => undefined),
      'seventh'
    );
    assert.equal(
      ev.subscribeUser(12, [], () => undefined),
      null,
      'total'
    );
    assert.equal(
      ev.subscribe(6, () => undefined),
      null,
      'total for cards too'
    );
    offs[0]!();
    assert.ok(
      ev.subscribeUser(9, [5], () => undefined),
      'slot freed'
    );
    ev.shutdown();
  });

  await test('user stream keeps the change stream open', async () => {
    const f = fake();
    const ev = make(f);
    const off = ev.subscribeUser(1, [1], () => undefined)!;
    await wait(80);
    assert.equal(f.closes, 0);
    off();
    await wait(80);
    assert.equal(f.closes, 1, 'closes after the last user left');
    ev.shutdown();
  });

  if (failed) {
    console.error(`${failed} failing`);
    process.exit(1);
  }
  console.log('adventureEvents: ok');
};
void main();
