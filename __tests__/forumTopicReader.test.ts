/**
 * services/forumTopicReader.service.ts with a simulated forum (no network):
 * offset pagination, slug redirects, login/gone/transient, window walking.
 * `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readTopicTail } from '../services/forumTopicReader.service';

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

const ORIGIN = 'https://forum.test';
const SLUG = 'aventura-teste';
const PAGE = 25;

const rowHtml = (id: number, author: string) =>
  `<div id="p${id}" class="poster-row post--${id}"><div class="poster-right"><div class="postbody"><div class="content clearfix"><div>x</div></div></div><div class="poster-user"><div class="poster-player"><span><strong>${author}</strong></span></div></div></div></div>`;

interface IFake {
  fetchImpl: typeof fetch;
  paths: string[];
  init: RequestInit[];
}

/** Topic with `authors[i]` as post i (ids 100 + i), 25 per page + ads. */
const forum = (
  authors: string[],
  over?: (path: string, n: number) => Response | undefined
): IFake => {
  const paths: string[] = [];
  const init: RequestInit[] = [];
  const total = Math.max(1, Math.ceil(authors.length / PAGE));
  const fetchImpl = (async (url: string | URL | Request, o?: RequestInit) => {
    const u = new URL(String(url));
    assert.equal(u.origin, ORIGIN);
    paths.push(u.pathname);
    init.push(o ?? {});
    const forced = over?.(u.pathname, paths.length);
    if (forced) return forced;
    const m = /^\/t376(?:p(\d+))?(?:-(.*))?$/.exec(u.pathname);
    if (!m) return new Response('nope', { status: 404 });
    const start = Number(m[1] ?? 0);
    // Production answers 404 to the bare /t{id}; only a dash form redirects.
    if (m[2] === undefined) return new Response('nope', { status: 404 });
    if (m[2] !== SLUG) {
      return new Response(null, {
        status: 301,
        headers: { location: `/t376${start ? `p${start}` : ''}-${SLUG}` },
      });
    }
    const slice = authors.slice(start, start + PAGE);
    const rows =
      rowHtml(0, 'Conteúdo patrocinado') +
      slice.map((a, i) => rowHtml(100 + start + i, a)).join('') +
      rowHtml(0, 'Conteúdo patrocinado');
    const head =
      slice.length > 0
        ? `<p class="pagina-n">Página <strong>${Math.floor(start / PAGE) + 1}</strong> de <strong>${total}</strong></p>`
        : '';
    const body = slice.length > 0 ? `<div class="posts">${rows}</div>` : '';
    return new Response(`<html><body>${head}${body}</body></html>`, {
      status: 200,
    });
  }) as typeof fetch;
  return { fetchImpl, paths, init };
};

const names = (n: number, narratorAt: number[] = []) =>
  Array.from({ length: n }, (_, i) =>
    narratorAt.includes(i) ? 'Narrador' : `Jogador ${i % 3}`
  );

const read = (
  f: IFake,
  extra: Partial<Parameters<typeof readTopicTail>[0]> = {}
) =>
  readTopicTail({
    topicId: 376,
    narratorName: 'narrador',
    deps: { fetchImpl: f.fetchImpl, origin: ORIGIN },
    ...extra,
  });

(async () => {
  await test('first read: page 1, then the tail; slug learned from 301', async () => {
    const f = forum(names(51, [49]));
    const r = await read(f);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.slug, SLUG);
    assert.equal(r.pageSize, 25);
    assert.equal(r.postCount, 51);
    assert.equal(r.foundNarrator, true);
    assert.equal(r.posts[r.posts.length - 1].id, 150);
    assert.ok(r.posts.every((p) => p.id > 0));
    for (let i = 1; i < r.posts.length; i += 1) {
      assert.ok(r.posts[i].id > r.posts[i - 1].id);
    }
    // 1: /t376- (301) 2: /-slug 3: tail (301'd on its own request, then slug known)
    assert.equal(f.paths[0], '/t376-');
    assert.equal(f.paths[1], `/t376-${SLUG}`);
    assert.ok(f.paths[2].startsWith('/t376p'));
    assert.ok(f.paths[2].endsWith(`-${SLUG}`));
  });

  await test('stale stored slug: 301 to the real one, not gone', async () => {
    const f = forum(names(60, [58]));
    const r = await read(f, {
      hint: { postCount: 55, pageSize: 25, slug: 'slug-velho' },
    });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.slug, SLUG);
    assert.deepEqual(f.paths.slice(0, 2), [
      '/t376p40-slug-velho',
      `/t376p40-${SLUG}`,
    ]);
    assert.ok(f.paths.length <= 6);
  });

  await test('request hardening: manual redirect, no credentials, UA', async () => {
    const f = forum(names(10, [9]));
    await read(f);
    for (const o of f.init) {
      assert.equal(o.redirect, 'manual');
      assert.equal(o.credentials, 'omit');
      assert.equal(o.cache, 'no-store');
      assert.ok(o.signal);
      assert.equal(
        (o.headers as Record<string, string>)['user-agent'],
        'if-database topic reader'
      );
    }
  });

  await test('single page topic: one request after the redirect', async () => {
    const f = forum(names(7, [3]));
    const r = await read(f);
    assert.ok(r.ok && r.postCount === 7 && r.posts.length === 7);
    assert.deepEqual(f.paths, ['/t376-', `/t376-${SLUG}`]);
  });

  await test('with hint: starts near the end, one request', async () => {
    const f = forum(names(60, [58]));
    const r = await read(f, {
      hint: { postCount: 55, pageSize: 25, slug: SLUG },
    });
    assert.ok(r.ok);
    assert.deepEqual(f.paths, [`/t376p40-${SLUG}`]);
    if (!r.ok) return;
    assert.equal(r.postCount, 60);
    assert.equal(r.posts[0].id, 140);
    assert.equal(r.posts.length, 20);
  });

  await test('round crossing pages: advances while pages are full', async () => {
    // hint says 20 posts, the topic grew to 80: start 5 is full, walk on.
    const f = forum(names(80, [79]));
    const r = await read(f, { hint: { postCount: 20, slug: SLUG } });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.postCount, 80);
    assert.equal(r.posts[0].id, 105);
    assert.equal(r.posts[r.posts.length - 1].id, 179);
    assert.equal(r.posts.length, 75);
    // 5, 30, 55 and one empty read past the end (offset pages make the
    // forum's "page X of Y" look like one more page exists)
    assert.equal(f.paths.length, 4);
  });

  await test('window without the narrator steps back', async () => {
    const f = forum(names(120, [10]));
    const r = await read(f, { hint: { postCount: 110, slug: SLUG } });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.foundNarrator, false); // only 3 steps back: 70, 45, 20
    assert.equal(r.posts[0].id, 100 + 20);
    assert.equal(f.paths.length, 5);
    const g = forum(names(120, [70]));
    const r2 = await read(g, { hint: { postCount: 110, slug: SLUG } });
    assert.ok(r2.ok && r2.foundNarrator);
  });

  await test('narrator name matches normalized (NFC, case, spaces)', async () => {
    const authors = names(5);
    authors[2] = 'Nárrador  Mestre';
    const f = forum(authors);
    const r = await read(f, {
      narratorName: ' NÁRRADOR mestre '.normalize('NFD'),
    });
    assert.ok(r.ok && r.foundNarrator);
  });

  await test('request cap: at most 6', async () => {
    const f = forum(names(400));
    const r = await read(f);
    assert.ok(f.paths.length <= 6, `${f.paths.length} requests`);
    assert.ok(r.ok);
  });

  await test('hint past the end falls back to page 1 flow', async () => {
    const f = forum(names(30, [29]));
    const r = await read(f, { hint: { postCount: 500, slug: SLUG } });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.postCount, 30);
    assert.equal(r.foundNarrator, true);
  });

  await test('302 to login -> login', async () => {
    const f = forum(
      names(5),
      () =>
        new Response(null, {
          status: 302,
          headers: { location: '/login?redirect=%2Ft376-x' },
        })
    );
    assert.deepEqual(await read(f), { ok: false, problem: 'login' });
    assert.equal(f.paths.length, 1);
  });

  await test('redirect to another origin or topic -> transient, not followed', async () => {
    for (const location of [
      'https://evil.test/t376-x',
      '/t999-outro',
      '/t3760-x',
      '/t376-x?a=1',
      '//evil.test/t376-x',
    ]) {
      const f = forum(
        names(5),
        () => new Response(null, { status: 301, headers: { location } })
      );
      assert.deepEqual(await read(f), { ok: false, problem: 'transient' });
      assert.equal(f.paths.length, 1, location);
    }
  });

  await test('never follows more than one redirect', async () => {
    const f = forum(
      names(5),
      () =>
        new Response(null, { status: 301, headers: { location: '/t376-a' } })
    );
    assert.deepEqual(await read(f), { ok: false, problem: 'transient' });
    assert.equal(f.paths.length, 2);
  });

  await test('404/410 -> gone; 500, network error, junk -> transient', async () => {
    const mk = (res: () => Response) => forum(names(5), () => res());
    assert.deepEqual(await read(mk(() => new Response('', { status: 404 }))), {
      ok: false,
      problem: 'gone',
    });
    assert.deepEqual(await read(mk(() => new Response('', { status: 410 }))), {
      ok: false,
      problem: 'gone',
    });
    assert.deepEqual(await read(mk(() => new Response('', { status: 503 }))), {
      ok: false,
      problem: 'transient',
    });
    assert.deepEqual(
      await read(mk(() => new Response('<html>manutenção</html>'))),
      { ok: false, problem: 'transient' }
    );
    const boom = await readTopicTail({
      topicId: 376,
      narratorName: 'n',
      deps: {
        origin: ORIGIN,
        fetchImpl: (async () => {
          throw new Error('segredo: ECONNRESET 10.0.0.1');
        }) as typeof fetch,
      },
    });
    assert.deepEqual(boom, { ok: false, problem: 'transient' });
  });

  await test('timeout: aborts after 10 s and reports transient', async () => {
    const realSet = global.setTimeout;
    let abortedBy = 0;
    // Run the 10 s timer at once; the fake fetch waits for the abort signal.
    global.setTimeout = ((fn: () => void, ms?: number) => {
      abortedBy = ms ?? 0;
      return realSet(fn, 0);
    }) as typeof setTimeout;
    try {
      const r = await readTopicTail({
        topicId: 376,
        narratorName: 'n',
        deps: {
          origin: ORIGIN,
          fetchImpl: ((_u: unknown, o?: RequestInit) =>
            new Promise((_res, rej) => {
              o?.signal?.addEventListener('abort', () =>
                rej(new Error('abort'))
              );
            })) as typeof fetch,
        },
      });
      assert.deepEqual(r, { ok: false, problem: 'transient' });
      assert.equal(abortedBy, 10_000);
    } finally {
      global.setTimeout = realSet;
    }
  });

  await test('oversized body (> 1 MB) -> transient', async () => {
    const f = forum(names(5), () => new Response('x'.repeat(1_100_000)));
    assert.deepEqual(await read(f), { ok: false, problem: 'transient' });
  });

  await test('refuses a non-https origin and bad topic ids', async () => {
    const f = forum(names(5));
    const http = await readTopicTail({
      topicId: 376,
      narratorName: 'n',
      deps: { fetchImpl: f.fetchImpl, origin: 'http://forum.test' },
    });
    assert.deepEqual(http, { ok: false, problem: 'transient' });
    for (const id of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const r = await read(f, { topicId: id });
      assert.equal(r.ok, false);
    }
    assert.equal(f.paths.length, 0);
  });

  await test('a hostile slug in the hint is ignored', async () => {
    const f = forum(names(5, [1]));
    await read(f, { hint: { postCount: 3, slug: '../../evil?x=1' } });
    assert.ok(f.paths.every((p) => /^\/t376(p\d+)?(-[a-z0-9-]*)$/.test(p)));
  });

  await test('reduced real fixtures round trip through the reader', async () => {
    const fix = (n: string) =>
      readFileSync(join(__dirname, 'fixtures', n), 'utf8');
    const pages: Record<string, string> = {
      '/t376-real': fix('topic-page1.html'),
      '/t376p25-real': fix('topic-page2.html'),
      '/t376p50-real': fix('topic-page3.html'),
      '/t376p37-real': fix('topic-offset37.html'),
    };
    const f: IFake = { paths: [], init: [], fetchImpl: null as never };
    f.fetchImpl = (async (url: string | URL | Request) => {
      const p = new URL(String(url)).pathname;
      f.paths.push(p);
      return new Response(pages[p] ?? '<html></html>');
    }) as typeof fetch;
    const r = await readTopicTail({
      topicId: 376,
      narratorName: 'Narrador Ficticio',
      hint: { postCount: 52, slug: 'real' },
      deps: { fetchImpl: f.fetchImpl, origin: ORIGIN },
    });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(f.paths, ['/t376p37-real']);
    assert.equal(r.postCount, 51);
    assert.equal(r.posts.length, 14);
    assert.equal(r.foundNarrator, true);
  });

  if (failed) {
    console.error(`\n${failed} test(s) failed`);
    process.exit(1);
  }
  console.log('\nall forumTopicReader tests passed');
})();
