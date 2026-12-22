/**
 * Forum script aventura-lancamentos.js (the [dar-xp]/[dar-item] cards): the
 * rows read from the structured status, and the panel's "open this screen in
 * the modal" message with its strict path whitelist. Runs the real file in a
 * vm with a minimal window/document. `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const APP = 'https://app.test';
const source = readFileSync(
  path.join(process.cwd(), '.forum-frontend/aventura-lancamentos.js'),
  'utf8'
);

interface IRow {
  lead: string;
  what: string;
  why: string;
  name?: boolean;
}
interface IApi {
  refresh: () => void;
  scan: () => void;
  safeScreenPath: (raw: unknown) => { path: string; label: string } | null;
  rowsOfEntry: (entry: unknown) => IRow[];
}

const posted: { which: string; message: unknown; target: unknown }[] = [];
const fakeWindow = (which: string) => ({
  postMessage: (message: unknown, target: unknown) =>
    posted.push({ which, message, target }),
});
const frameWindow = fakeWindow('A');
const frames = [
  { contentWindow: frameWindow, src: '/embed/aventura/990001' },
  { contentWindow: fakeWindow('B'), src: '/embed/aventura/990001?x=1' },
  { contentWindow: fakeWindow('other'), src: '/embed/aventura/990002' },
].map((f) => ({
  contentWindow: f.contentWindow,
  parentNode: null,
  getAttribute: (k: string) => (k === 'src' ? `${APP}${f.src}` : null),
}));

// ---- fake clock, timers, fetch and cards (polling tests) ----
let clock = 1_000_000;
class FakeDate extends Date {
  static now() {
    return clock;
  }
}
interface ITimer {
  id: number;
  at: number;
  fn: () => void;
}
let timers: ITimer[] = [];
let timerSeq = 0;
const fetched: string[] = [];
let fetchPlan: (() => unknown)[] = [];
let drawCount = 0;
const docListeners: Record<string, (() => void)[]> = {};
const winListeners: Record<string, (() => void)[]> = {};
const doc0 = { hidden: false, visibilityState: 'visible' };
const cards: unknown[] = [];
const makeCard = () => {
  const attrs: Record<string, string> = { 'data-aventura': '990001' };
  return {
    getAttribute: (k: string) => attrs[k] ?? null,
    setAttribute: (k: string, v: string) => {
      attrs[k] = v;
    },
    // draw() asks this once per redraw: a cheap way to count redraws.
    classList: {
      contains: () => {
        drawCount += 1;
        return false;
      },
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
  };
};
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};
const advance = async (ms: number) => {
  const end = clock + ms;
  for (;;) {
    const next = timers
      .filter((t) => t.at <= end)
      .sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers = timers.filter((t) => t !== next);
    clock = Math.max(clock, next.at);
    next.fn();
    await flush();
  }
  clock = end;
};
const push = (
  list: Record<string, (() => void)[]>,
  t: string,
  fn: () => void
) => (list[t] ??= []).push(fn);
const drop = (
  list: Record<string, (() => void)[]>,
  t: string,
  fn: () => void
) => {
  list[t] = (list[t] ?? []).filter((f) => f !== fn);
};
const fire = (list: Record<string, (() => void)[]>, t: string) =>
  (list[t] ?? []).slice().forEach((fn) => fn());
const opened: { path: string; label: string }[] = [];
const listeners: Record<string, ((event: unknown) => void)[]> = {};
const win: Record<string, unknown> = {
  IFDB: { appBase: () => APP },
  IFDBModal: {
    open: (p: string, label: string) => opened.push({ path: p, label }),
  },
  Date: FakeDate,
  fetch: (url: string) => {
    fetched.push(url);
    const out = (fetchPlan.shift() ?? (() => ({ exists: false })))();
    if (out instanceof Error) return Promise.reject(out);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(out) });
  },
  addEventListener: (type: string, fn: (event: unknown) => void) => {
    (listeners[type] ??= []).push(fn);
    push(winListeners, type, fn as () => void);
  },
  removeEventListener: (type: string, fn: () => void) =>
    drop(winListeners, type, fn),
  setTimeout: (fn: () => void, ms: number) => {
    timerSeq += 1;
    timers.push({ id: timerSeq, at: clock + ms, fn });
    return timerSeq;
  },
  clearTimeout: (id: number) => {
    timers = timers.filter((t) => t.id !== id);
  },
  open: () => undefined,
  location: { href: '' },
};
const doc = {
  readyState: 'complete',
  body: null,
  head: { appendChild: () => undefined },
  createElement: () => ({ setAttribute: () => undefined }),
  querySelectorAll: (selector: string) =>
    selector === 'iframe.aventura-embed' ? frames : cards,
  getElementById: () => null,
  addEventListener: (t: string, fn: () => void) => push(docListeners, t, fn),
  removeEventListener: (t: string, fn: () => void) => drop(docListeners, t, fn),
  get hidden() {
    return doc0.hidden;
  },
  get visibilityState() {
    return doc0.visibilityState;
  },
};
win.window = win;
win.document = doc;
vm.runInNewContext(source, win);
const raw = win.IFDBAventuraLanc as IApi;
const hide = (hidden: boolean) => {
  doc0.hidden = hidden;
  doc0.visibilityState = hidden ? 'hidden' : 'visible';
  fire(docListeners, 'visibilitychange');
};
// Objects from the vm realm: round-trip so deepEqual sees plain arrays.
const api: IApi = {
  safeScreenPath: (p) => raw.safeScreenPath(p),
  refresh: () => raw.refresh(),
  scan: () => raw.scan(),
  rowsOfEntry: (e) => JSON.parse(JSON.stringify(raw.rowsOfEntry(e))),
};

const send = (event: Record<string, unknown>) =>
  (listeners.message ?? []).forEach((fn) => fn(event));
const msg = (p: unknown, extra: Record<string, unknown> = {}) => ({
  origin: APP,
  source: frameWindow,
  data: { source: 'ifdb-embed', type: 'embed:open-aventura', path: p },
  ...extra,
});

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const ID = 'a'.repeat(24);

test('whitelist: accepts only the three screens with post/only/edit', () => {
  const ok = [
    '/embed/aventura/990001/dar-xp?post=14',
    `/embed/aventura/990001/dar-item?post=14&only=${ID}`,
    `/embed/aventura/990001/dar-xp?post=14&edit=${ID}`,
    '/embed/aventura/990001/finalizar',
    '/embed/aventura/990001/finalizar?post=3',
  ];
  for (const p of ok) assert.equal(api.safeScreenPath(p)?.path, p, p);
  const bad = [
    'https://evil.test/embed/aventura/1/dar-xp',
    '//evil.test/embed/aventura/1/dar-xp',
    '/embed/aventura/abc/dar-xp',
    '/embed/aventura/1/dar-xp/../../x',
    '/embed/aventura/1/outra',
    '/embed/aventura/1/dar-xp?post=x',
    '/embed/aventura/1/dar-xp?post=1&post=2',
    '/embed/aventura/1/dar-xp?post=1&next=/x',
    '/embed/aventura/1/dar-xp?only=123',
    `/embed/aventura/1/dar-xp?edit=${ID}z`,
    '/embed/aventura/1/dar-xp?post=1#x',
    '/embed/aventura/1/dar-xp?post=1%2f',
    '/api/embed/adventures/1/status',
    '',
    null,
    42,
  ];
  for (const p of bad) assert.equal(api.safeScreenPath(p), null, String(p));
});

test('panel message opens the modal with the rebuilt path', () => {
  opened.length = 0;
  send(msg(`/embed/aventura/990001/dar-item?post=14&only=${ID}`));
  assert.deepEqual(opened, [
    {
      path: `/embed/aventura/990001/dar-item?post=14&only=${ID}`,
      label: 'Dar item',
    },
  ]);
});

test('panel message: wrong origin, frame, type or path is ignored', () => {
  opened.length = 0;
  send(msg('/embed/aventura/1/dar-xp?post=1', { origin: 'https://evil.test' }));
  send(msg('/embed/aventura/1/dar-xp?post=1', { source: {} }));
  send(
    msg('/embed/aventura/1/dar-xp?post=1', {
      data: { source: 'ifdb-embed', type: 'modal:close', path: '/x' },
    })
  );
  send(
    msg('/embed/aventura/1/dar-xp?post=1', {
      data: { source: 'other', type: 'embed:open-aventura', path: '/x' },
    })
  );
  send(msg('/api/anything'));
  assert.deepEqual(opened, []);
});

test('rows: structured rows and reason, reason may contain " — "', () => {
  const rows = api.rowsOfEntry({
    kind: 'xp',
    summary: 'ignored',
    reason: 'Boa cena — com travessão',
    rows: [
      { who: 'Ana', xp: 100 },
      { who: 'Bia', xp: 250 },
      { who: 'Caio', xp: 100 },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.lead, r.what, r.why]),
    [
      ['+100 XP', 'Ana, Caio', 'Boa cena — com travessão'],
      ['+250 XP', 'Bia', ''],
    ]
  );
});

test('rows: item names with "; " and " para " stay whole', () => {
  const rows = api.rowsOfEntry({
    kind: 'item',
    summary: 'ignored',
    reason: null,
    rows: [
      {
        who: 'Ana',
        items: [
          { name: 'Poção; grande', qty: 1 },
          { name: 'Carta para o rei', qty: 2 },
        ],
        gil: 1500,
      },
      { who: 'Bia', gil: 10 },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].lead, 'Ana');
  assert.ok(rows[0].name);
  assert.equal(
    rows[0].what,
    `Poção; grande, 2× Carta para o rei, ${(1500).toLocaleString('pt-BR')} gil`
  );
  assert.equal(rows[1].what, '10 gil');
});

test('rows: without `rows` it falls back to the summary', () => {
  const rows = api.rowsOfEntry({
    kind: 'xp',
    summary: '+500 XP: Ana, Bia — motivo',
  });
  assert.deepEqual(
    rows.map((r) => [r.lead, r.what, r.why]),
    [['+500 XP', 'Ana, Bia', 'motivo']]
  );
});

// ---- embed:adventure-changed and polling (async, run in order) ----

const changed = (
  extra: Record<string, unknown> = {},
  topicId: unknown = 990001
) =>
  msg('', {
    data: { source: 'ifdb-embed', type: 'embed:adventure-changed', topicId },
    ...extra,
  });

test('adventure-changed: ignored without cards (nothing to read)', () => {
  // No cards on the page: refresh() has no topic, so it never fetches.
  fetched.length = 0;
  send(changed());
  assert.equal(fetched.length, 0);
});

const asyncTests: [string, () => Promise<void>][] = [];
const atest = (name: string, fn: () => Promise<void>) =>
  asyncTests.push([name, fn]);

const reset = () => {
  fetched.length = 0;
  fetchPlan = [];
  drawCount = 0;
};

atest('adventure-changed: valid message reads the status again', async () => {
  cards.length = 0;
  cards.push(makeCard());
  fetchPlan = [() => ({ exists: false })];
  raw.scan();
  await flush();
  reset();
  fetchPlan = [() => ({ exists: true, n: 1 })];
  send(changed());
  await flush();
  assert.equal(fetched.length, 1);
  assert.match(fetched[0], /\/adventures\/990001\/status$/);
});

atest(
  'adventure-changed: wrong origin, frame, type or topicId ignored',
  async () => {
    reset();
    send(changed({ origin: 'https://evil.test' }));
    send(changed({ source: {} }));
    send(
      changed({
        data: { source: 'other', type: 'embed:adventure-changed', topicId: 1 },
      })
    );
    send(changed({}, 'abc'));
    send(changed({}, 0));
    send(changed({}, 1.5));
    send(changed({}, null));
    send(changed({}, { x: 1 }));
    await flush();
    assert.equal(fetched.length, 0);
  }
);

atest('adventure-changed while a read is running reads once more', async () => {
  reset();
  fetchPlan = [() => ({ exists: true, n: 2 }), () => ({ exists: true, n: 3 })];
  raw.refresh();
  send(changed());
  await flush();
  assert.equal(fetched.length, 2);
});

atest(
  'polling: every 30 s, redraws only when the payload changed',
  async () => {
    reset();
    const same = () => ({ exists: true, n: 3 });
    fetchPlan = [same, same, () => ({ exists: true, n: 4 })];
    await advance(29_000);
    assert.equal(fetched.length, 0);
    await advance(1_000);
    assert.equal(fetched.length, 1);
    assert.equal(drawCount, 0, 'unchanged payload: no redraw');
    await advance(30_000);
    assert.equal(fetched.length, 2);
    assert.equal(drawCount, 0);
    await advance(30_000);
    assert.equal(fetched.length, 3);
    assert.equal(drawCount, 1, 'changed payload: one redraw');
  }
);

atest('polling: stops while hidden, reads again on return', async () => {
  reset();
  hide(true);
  await advance(5 * 60_000);
  assert.equal(fetched.length, 0);
  hide(false);
  await flush();
  assert.equal(fetched.length, 1, 'visibility return reads at once');
  await advance(30_000);
  assert.equal(fetched.length, 2);
});

atest('polling: stops after 30 min idle, resumes on interaction', async () => {
  reset();
  fire(winListeners, 'mousemove');
  await advance(31 * 60_000);
  const before = fetched.length;
  assert.ok(before > 0 && before <= 31 * 2 - 1, `read ${before} times`);
  await advance(10 * 60_000);
  assert.equal(fetched.length, before, 'idle: no more reads');
  fire(winListeners, 'keydown');
  await flush();
  assert.equal(fetched.length, before + 1, 'interaction resumes');
  await advance(30_000);
  assert.equal(fetched.length, before + 2);
});

atest('polling: backs off on errors and recovers', async () => {
  reset();
  fetchPlan = [
    () => new Error('x'),
    () => new Error('x'),
    () => new Error('x'),
  ];
  fire(winListeners, 'scroll');
  await advance(30_000);
  assert.equal(fetched.length, 1);
  await advance(30_000);
  assert.equal(fetched.length, 1, 'second wait is longer than 30 s');
  await advance(30_000);
  assert.equal(fetched.length, 2);
  await advance(120_000);
  assert.equal(fetched.length, 3);
  await advance(5 * 60_000);
  assert.ok(fetched.length <= 6, 'never hammers the server');
});

atest('polling: cards gone, no timer and no listeners left', async () => {
  reset();
  cards.length = 0;
  await advance(10 * 60_000);
  assert.equal(timers.length, 0);
  assert.equal((winListeners.mousemove ?? []).length, 0);
  assert.equal((docListeners.visibilitychange ?? []).length, 0);
});

// ---- server-sent events ----
interface IFakeSource {
  close: () => void;
  url: string;
  readyState: number;
  closed: boolean;
  handlers: Record<string, (() => void)[]>;
  onerror: (() => void) | null;
}
const sources: IFakeSource[] = [];
class FakeEventSource {
  url: string;
  readyState = 0;
  closed = false;
  handlers: Record<string, (() => void)[]> = {};
  onerror: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    sources.push(this);
  }
  addEventListener(type: string, fn: () => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
}
const live = () => sources.filter((s) => !s.closed);
const emit = (s: IFakeSource, type: string) => {
  if (type === 'ready') s.readyState = 1;
  (s.handlers[type] ?? []).slice().forEach((fn) => fn());
};
const dropAll = () => {
  win.EventSource = undefined;
  cards.length = 0;
  // With no card left, the next event makes the script detach and close.
  for (const s of live()) emit(s, 'changed');
  for (const s of live()) s.close();
  sources.length = 0;
  timers = [];
};
const startWithSse = async () => {
  reset();
  dropAll();
  win.EventSource = FakeEventSource;
  cards.push(makeCard());
  raw.scan();
  await flush();
  const first = live()[0];
  fetched.length = 0;
  fetchPlan = [];
  return first;
};

atest(
  'sse: opens for the topic; ready reads; connected means no polling',
  async () => {
    const s = await startWithSse();
    assert.equal(s.url, `${APP}/api/embed/adventures/990001/events`);
    emit(s, 'ready');
    await flush();
    assert.equal(fetched.length, 1, 'ready reads once');
    assert.equal(timers.length, 0, 'no poll timer while connected');
    await advance(60 * 60_000);
    assert.equal(fetched.length, 1, 'an hour connected: no reads at all');
    emit(s, 'changed');
    await flush();
    assert.equal(fetched.length, 2, 'changed reads the status');
    assert.equal(timers.length, 0);
  }
);

atest(
  'sse: drop falls back to 30 s polling; reconnect reads and stops it',
  async () => {
    const s = await startWithSse();
    emit(s, 'ready');
    await flush();
    fetched.length = 0;
    s.onerror?.();
    assert.equal(live().length, 1, 'browser retries by itself, not closed');
    await advance(29_000);
    assert.equal(fetched.length, 0);
    await advance(1_000);
    assert.equal(fetched.length, 1, 'polling is back at 30 s');
    emit(s, 'ready');
    await flush();
    assert.equal(fetched.length, 2, 'reconnect reads at once');
    assert.equal(timers.length, 0, 'polling cancelled');
    await advance(10 * 60_000);
    assert.equal(fetched.length, 2);
  }
);

atest(
  'sse: closed for good (HTTP error) polls, then tries a new stream',
  async () => {
    const s = await startWithSse();
    s.readyState = 2;
    s.onerror?.();
    assert.equal(live().length, 0);
    await advance(30_000);
    assert.equal(fetched.length, 1);
    assert.equal(live().length, 1, 'a later tick opens a new stream');
    emit(live()[0], 'ready');
    await flush();
    assert.equal(timers.length, 0);
  }
);

atest(
  'sse: hidden closes it with no polling; return reopens and reads',
  async () => {
    const s = await startWithSse();
    emit(s, 'ready');
    await flush();
    fetched.length = 0;
    hide(true);
    assert.equal(live().length, 0);
    await advance(10 * 60_000);
    assert.equal(fetched.length, 0);
    assert.equal(timers.length, 0);
    hide(false);
    await flush();
    assert.equal(fetched.length, 1, 'return reads at once');
    assert.equal(live().length, 1, 'return reopens');
    emit(live()[0], 'ready');
    await flush();
    assert.equal(timers.length, 0);
  }
);

atest(
  'sse: changed forwards to the iframes of that topic, coalesced',
  async () => {
    const s = await startWithSse();
    emit(s, 'ready');
    await flush();
    await advance(1_000);
    posted.length = 0;
    emit(s, 'changed');
    await flush();
    const expected = {
      source: 'ifdb-forum',
      type: 'forum:adventure-changed',
      topicId: 990001,
    };
    assert.deepEqual(
      JSON.parse(JSON.stringify(posted.map((p) => [p.which, p.target]))),
      [
        ['A', APP],
        ['B', APP],
      ],
      'both frames of the topic, exact origin, none for the other topic'
    );
    assert.deepEqual(JSON.parse(JSON.stringify(posted[0].message)), expected);
    // A burst inside 300 ms: nothing now, one trailing message per frame.
    emit(s, 'changed');
    emit(s, 'changed');
    emit(s, 'changed');
    await flush();
    assert.equal(posted.length, 2, 'suppressed inside the window');
    await advance(300);
    assert.equal(posted.length, 4, 'one trailing message per frame');
    await advance(5_000);
    assert.equal(posted.length, 4);
    // A reconnect (second ready) forwards too; the first ready does not.
    emit(s, 'ready');
    await flush();
    assert.equal(posted.length, 6);
  }
);

atest('sse: no card for the topic of an iframe means no message', async () => {
  const s = await startWithSse();
  emit(s, 'ready');
  await flush();
  const saved = frames.splice(0, 2);
  posted.length = 0;
  await advance(1_000);
  emit(s, 'changed');
  await flush();
  frames.unshift(...saved);
  assert.equal(posted.length, 0, 'only the other topic is on the page');
});

atest('sse: no cards left closes the stream', async () => {
  const s = await startWithSse();
  emit(s, 'ready');
  await flush();
  fetched.length = 0;
  cards.length = 0;
  emit(s, 'changed');
  await flush();
  assert.equal(s.closed, true);
  assert.equal(fetched.length, 0);
  assert.equal((winListeners.mousemove ?? []).length, 0);
  dropAll();
});

const run = async () => {
  for (const [name, fn] of asyncTests) {
    try {
      await fn();
      console.log(`  ok  ${name}`);
    } catch (e) {
      failed += 1;
      console.error(`FAIL  ${name}\n`, e);
    }
  }
  if (failed) {
    console.error(`${failed} failing`);
    process.exit(1);
  }
  console.log('forumAventuraLancamentos: ok');
};
void run();
