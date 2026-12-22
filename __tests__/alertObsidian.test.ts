/**
 * Obsidian routes, hub, adapter and plugin download. No network and no
 * database: the services are simulated.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';

const TOKEN = 'a'.repeat(43);
let proven: number | null = 7;
let status: string | null = 'active';
let pending: { id: string; key: string }[] = [];
let limitReached = false;
const acked: string[][] = [];
const removed: string[] = [];

class AlertChannelError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
const channel = {
  _id: 'c1',
  forumUserId: 7,
  obsidian: { tokenHash: 'hash' },
};
const mocks: Record<string, unknown> = {
  '@/lib/db': { connectDB: async () => {} },
  '@/services/auth.service': { getProvenForumUser: async () => proven },
  '@/services/alertChannels.service': {
    AlertChannelError,
    createPairing: async () => ({
      code: 'AAAA-BBBB',
      expiresAt: new Date(0),
    }),
    consumePairing: async (code: string) => (code === 'GOOD' ? 7 : null),
    createObsidianChannel: async () => {
      if (limitReached) throw new AlertChannelError('limit');
      return { channel, token: TOKEN };
    },
    findObsidianChannel: async (token: string) =>
      token === TOKEN && status !== null ? channel : null,
    removeChannel: async (_user: number, id: string) => void removed.push(id),
    ackDeliveries: async (_id: string, ids: string[]) => void acked.push(ids),
  },
  '@/services/alertObsidian.service': {
    getDeviceStatus: async () => status,
    listDeviceAlerts: async (_id: string, exclude: string[]) =>
      pending.filter((p) => !exclude.includes(p.id)),
  },
};
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  return mocks[request] ?? originalLoad.call(this, request, ...rest);
};

let failed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, error);
  }
};

const BASE = 'https://app.invalid/api/alerts/obsidian';
let ip = 0;
const req = (
  path: string,
  init: RequestInit & { headers?: Record<string, string> } = {}
) =>
  new Request(`${BASE}/${path}`, {
    ...init,
    headers: { 'x-forwarded-for': `10.0.0.${(ip += 1)}`, ...init.headers },
  });
const post = (path: string, body: unknown, headers = {}) =>
  req(path, { method: 'POST', body: JSON.stringify(body), headers });
const auth = { authorization: `Bearer ${TOKEN}` };

/** Reads the stream until `done` accepts the text so far. */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  done: (text: string) => boolean
): Promise<string> {
  let text = '';
  while (!done(text)) {
    const chunk = await reader.read();
    if (chunk.done) break;
    text += new TextDecoder().decode(chunk.value);
  }
  return text;
}
const tick = () => new Promise((r) => setTimeout(r, 20));

async function main() {
  const code = await import('../app/api/alerts/obsidian/code/route');
  const pair = await import('../app/api/alerts/obsidian/pair/route');
  const ack = await import('../app/api/alerts/obsidian/ack/route');
  const stream = await import('../app/api/alerts/obsidian/stream/route');
  const plugin = await import('../app/api/alerts/obsidian/plugin/route');
  const { alertHub, createAlertHub } = await import('../lib/alertHub');
  const { obsidianAdapter } = await import('../lib/alertChannels/obsidian');
  const { createPluginLimiter } = await import('../lib/alertObsidianHttp');

  const origin = { origin: 'https://app.invalid', host: 'app.invalid' };

  await test('code: same origin and proven account only', async () => {
    const ok = await code.POST(post('code', {}, origin));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).code, 'AAAA-BBBB');
    const other = { ...origin, origin: 'https://evil.invalid' };
    assert.equal((await code.POST(post('code', {}, other))).status, 403);
    assert.equal((await code.POST(post('code', {}))).status, 403);
    proven = null;
    assert.equal((await code.POST(post('code', {}, origin))).status, 401);
    proven = 7;
  });

  await test('pair: code for token, bad code, limit of devices', async () => {
    const ok = await pair.POST(post('pair', { code: 'GOOD' }));
    assert.deepEqual(await ok.json(), { token: TOKEN });
    assert.equal((await pair.POST(post('pair', { code: 'BAD' }))).status, 400);
    assert.equal((await pair.POST(post('pair', null))).status, 400);
    const huge = post('pair', { code: 'x'.repeat(3000) });
    assert.equal((await pair.POST(huge)).status, 413);
    limitReached = true;
    assert.equal((await pair.POST(post('pair', { code: 'GOOD' }))).status, 409);
    limitReached = false;
  });

  await test('pair: 10 per minute per address', async () => {
    const same = { 'x-forwarded-for': '10.9.9.9' };
    for (let i = 0; i < 10; i += 1) {
      const res = await pair.POST(post('pair', { code: 'BAD' }, same));
      assert.equal(res.status, 400);
    }
    const res = await pair.POST(post('pair', { code: 'GOOD' }, same));
    assert.equal(res.status, 429);
  });

  await test('CORS only for the Obsidian origins', async () => {
    for (const o of [
      'app://obsidian.md',
      'capacitor://localhost',
      'http://localhost',
    ]) {
      const res = pair.OPTIONS(req('pair', { headers: { origin: o } }));
      assert.equal(res.headers.get('access-control-allow-origin'), o);
    }
    for (const o of ['https://evil.invalid', 'http://localhost:8080', 'null']) {
      const res = stream.OPTIONS(req('stream', { headers: { origin: o } }));
      assert.equal(res.headers.get('access-control-allow-origin'), null);
    }
  });

  await test('ack: needs the token, passes only strings', async () => {
    assert.equal((await ack.POST(post('ack', { ids: [] }))).status, 401);
    const bad = { authorization: `Bearer ${'b'.repeat(43)}` };
    assert.equal((await ack.POST(post('ack', { ids: [] }, bad))).status, 401);
    const wrong = post('ack', { ids: [{ $ne: 1 }] }, auth);
    assert.equal((await ack.POST(wrong)).status, 400);
    assert.equal(acked.length, 0);
    const ok = await ack.POST(post('ack', { ids: ['x1'] }, auth));
    assert.equal(ok.status, 200);
    assert.deepEqual(acked, [['x1']]);
  });

  await test('unpair removes the channel of the token', async () => {
    const res = await pair.DELETE(
      req('pair', { method: 'DELETE', headers: auth })
    );
    assert.equal(res.status, 200);
    assert.deepEqual(removed, ['c1']);
  });

  await test('stream: refuses without token, never reads the URL', async () => {
    assert.equal((await stream.GET(req('stream'))).status, 401);
    const inUrl = req(`stream?token=${TOKEN}`);
    assert.equal((await stream.GET(inUrl)).status, 401);
  });

  await test('stream: backlog, live, pause, removal', async () => {
    pending = [{ id: 'd1', key: 'k1' }];
    status = 'active';
    const abort = new AbortController();
    const res = await stream.GET(
      req('stream', { headers: auth, signal: abort.signal })
    );
    assert.match(res.headers.get('content-type')!, /event-stream/);
    const reader = res.body!.getReader();
    const first = await readUntil(reader, (t) => t.includes('d1'));
    assert.match(first, /event: ready/);
    assert.match(first, /"backlog":true/);

    pending.push({ id: 'd2', key: 'k2' });
    await obsidianAdapter.send(channel as never);
    const live = await readUntil(reader, (t) => t.includes('d2'));
    assert.match(live, /"backlog":false/);
    assert.doesNotMatch(live, /d1/);

    status = 'paused';
    pending.push({ id: 'd3', key: 'k3' });
    alertHub().notify('c1');
    await tick();
    status = null;
    alertHub().notify('c1');
    const end = await readUntil(reader, () => false);
    assert.match(end, /event: revoked/);
    assert.doesNotMatch(end, /d3/);
    status = 'active';
  });

  await test('stream: two connections per device, freed on close', async () => {
    pending = [];
    const open = async () => {
      const abort = new AbortController();
      const res = await stream.GET(
        req('stream', { headers: auth, signal: abort.signal })
      );
      return { res, abort };
    };
    const a = await open();
    const b = await open();
    const c = await open();
    assert.deepEqual(
      [a.res.status, b.res.status, c.res.status],
      [200, 200, 503]
    );
    a.abort.abort();
    const d = await open();
    assert.equal(d.res.status, 200);
    b.abort.abort();
    d.abort.abort();
  });

  await test('hub: total limit', () => {
    const hub = createAlertHub(2, 2);
    const s = () => ({ wake() {}, close() {} });
    const off = hub.add('a', s());
    assert.ok(off);
    assert.ok(hub.add('b', s()));
    assert.equal(hub.add('c', s()), null);
    off();
    off();
    assert.ok(hub.add('c', s()));
    assert.equal(hub.add('d', s()), null);
  });

  await test('rate limit: a forged address still meets the total', () => {
    const limiter = createPluginLimiter(2, 5);
    const from = (ip: string) =>
      new Request(BASE, { headers: { 'x-forwarded-for': ip } });
    assert.ok(limiter.hit(from('1.1.1.1')));
    assert.ok(limiter.hit(from('1.1.1.1')));
    assert.ok(!limiter.hit(from('1.1.1.1')));
    const forged = [2, 3, 4, 5].map((n) => limiter.hit(from(`2.2.2.${n}`)));
    assert.deepEqual(forged, [true, true, true, false]);
  });

  await test('plugin download: zip with manifest and main.js', async () => {
    const res = await plugin.GET();
    assert.equal(res.status, 200);
    const zip = Buffer.from(await res.arrayBuffer());
    const names: string[] = [];
    let at = 0;
    while (zip.readUInt32LE(at) === 0x04034b50) {
      const size = zip.readUInt32LE(at + 18);
      const name = zip.subarray(at + 30, at + 30 + zip.readUInt16LE(at + 26));
      names.push(name.toString());
      at += 30 + name.length + size;
    }
    assert.deepEqual(names, [
      'if-database-avisos/manifest.json',
      'if-database-avisos/main.js',
    ]);
  });

  if (failed) process.exit(1);
  process.exit(0);
}

void main();
