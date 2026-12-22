/** Pure logic of the plugin and the stream loop. No network. */
import assert from 'node:assert/strict';
import {
  appendAlerts,
  backoffDelay,
  createSseParser,
  escapeMarkdown,
  formatAlertLine,
  normalizeAppUrl,
  noticeText,
  parseAlertBatch,
  type IAlertItem,
} from '../src/logic';
import { runStream, type IStreamOptions } from '../src/stream';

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

const item = (n: number, extra: Partial<IAlertItem> = {}): IAlertItem => ({
  id: `id${n}`,
  key: `1-2-p${n}`,
  topicTitle: 'A torre',
  text: 'Caine postou',
  url: 'https://forum.invalid/t1-torre#5',
  createdAt: '2026-12-22T12:00:00.000Z',
  ...extra,
});

/** A response that sends `chunks` and ends. */
const sse = (...chunks: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk));
        c.close();
      },
    })
  );

async function main() {
  await test('backoff from 5 s to 5 min', () => {
    assert.deepEqual(
      [0, 1, 2, 6, 99].map(backoffDelay),
      [5000, 10_000, 20_000, 300_000, 300_000]
    );
  });

  await test('app url: https, or http only on this machine', () => {
    assert.equal(normalizeAppUrl(' https://a.b/x/ '), 'https://a.b');
    assert.equal(
      normalizeAppUrl('http://localhost:3000'),
      'http://localhost:3000'
    );
    assert.equal(normalizeAppUrl('http://a.b'), null);
    assert.equal(normalizeAppUrl('abc'), null);
  });

  await test('SSE across chunk borders, pings ignored', () => {
    const parse = createSseParser();
    assert.deepEqual(parse(': ping\n\nevent: rea'), []);
    assert.deepEqual(parse('dy\ndata: {}\n'), []);
    assert.deepEqual(parse('\n'), [{ event: 'ready', data: '{}' }]);
  });

  await test('malformed batches are dropped', () => {
    assert.deepEqual(parseAlertBatch('nope').items, []);
    assert.deepEqual(parseAlertBatch('null').items, []);
    const data = JSON.stringify({ backlog: true, items: [item(1), { id: 1 }] });
    assert.equal(parseAlertBatch(data).items.length, 1);
  });

  await test('server text is inert', () => {
    const out = escapeMarkdown('![[x]] `js` <img> <% a %> $1\n%%');
    assert.equal(
      out,
      '\\!\\[\\[x\\]\\] \\`js\\` &lt;img&gt; &lt;\\% a \\%&gt; \\$1 \\%\\%'
    );
    const line = formatAlertLine(
      item(1, { url: 'javascript:alert(1)', key: 'k%%x' })
    );
    assert.doesNotMatch(line, /javascript/);
    assert.match(line, /%%if-aviso:kx%%$/);
  });

  await test('a URL in a title or name is not a link', () => {
    const out = escapeMarkdown(
      'https://a.invalid obsidian://open?x www.b.invalid c@d.invalid'
    );
    assert.doesNotMatch(out, /:\/\/|www\.|c@d/);
    assert.equal(
      out.replace(/\u200b/g, ''),
      'https://a.invalid obsidian://open?x www.b.invalid c@d.invalid'
    );
    // Our own link to the forum stays one.
    assert.match(formatAlertLine(item(1)), /\(\[abrir\]\(https:\/\//);
  });

  await test('note: header, no duplicates, backlog group', () => {
    const batch = { backlog: true, items: [item(1), item(2), item(2)] };
    const first = appendAlerts('', batch);
    assert.equal(first.added.length, 2);
    assert.match(first.content, /^# Avisos IF\n\n\*\*2 avisos enquanto/);
    assert.equal(
      noticeText(batch, first.added),
      '2 avisos enquanto você estava fora'
    );
    const again = appendAlerts(first.content, batch);
    assert.equal(again.content, first.content);
    assert.equal(again.added.length, 0);
    const next = appendAlerts(first.content, {
      backlog: false,
      items: [item(3)],
    });
    assert.equal(next.content.split('\n- ').length, 4);
    // Continues the list, without a blank line in between.
    assert.match(next.content, /p2%%\n- /);
    assert.equal(
      noticeText({ backlog: false, items: [] }, next.added),
      'A torre: Caine postou'
    );
  });

  const run = async (
    responses: (Response | Error)[],
    extra: Partial<IStreamOptions> = {}
  ) => {
    const waits: number[] = [];
    const got: string[] = [];
    const stop = new AbortController();
    const end = await runStream({
      url: 'https://app.invalid',
      token: 'T',
      signal: stop.signal,
      onStatus: () => {},
      onAlerts: async (batch) => void got.push(...batch.items.map((i) => i.id)),
      sleep: async (ms) => {
        waits.push(ms);
      },
      fetch: async (input, init) => {
        assert.doesNotMatch(String(input), /T$|token/);
        assert.equal(
          (init!.headers as Record<string, string>).Authorization,
          'Bearer T'
        );
        const next = responses.shift();
        if (!next) stop.abort();
        if (!next || next instanceof Error) throw next ?? new Error('end');
        return next;
      },
      ...extra,
    });
    return { end, waits, got };
  };

  await test('stream: backoff grows, resets on ready, 401 ends', async () => {
    const batch = JSON.stringify({ backlog: false, items: [item(1)] });
    const result = await run([
      new Error('offline'),
      new Response('', { status: 503 }),
      sse('event: ready\ndata: {}\n\n', `event: alerts\ndata: ${batch}\n\n`),
      new Response('', { status: 401 }),
    ]);
    assert.equal(result.end, 'unauthorized');
    assert.deepEqual(result.waits, [5000, 10_000, 5000]);
    assert.deepEqual(result.got, ['id1']);
  });

  await test('stream: revoked ends; stopping ends', async () => {
    const revoked = await run([sse('event: revoked\ndata: {}\n\n')]);
    assert.equal(revoked.end, 'unauthorized');
    assert.equal((await run([])).end, 'stopped');
  });

  if (failed) process.exit(1);
}

void main();
