/**
 * lib/forumTopicPosts.ts: reads who wrote each post from an anonymous
 * Forumeiros topic page. Fixtures in __tests__/fixtures are reduced copies of
 * real pages (texts and names replaced). `npm run test:adventures`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseTopicPage } from '../lib/forumTopicPosts';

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
const fixture = (name: string) =>
  readFileSync(join(__dirname, 'fixtures', name), 'utf8');

const row = (id: number | string, author: string, content = 'texto') =>
  `<div id="p${id}" class="poster-row post--${id}"><div class="poster-right"><div class="postbody"><div class="content clearfix"><div>${content}</div></div></div><div class="poster-user"><div class="poster-player"><span class="x"><strong>${author}</strong></span></div></div></div></div>`;
const page = (rows: string, pager = '') =>
  `<html><body>${pager}<div class="posts">${rows}</div></body></html>`;
const pager = (x: number, y: number) =>
  `<p class="pagina-n">Página <strong>${x}</strong> de <strong>${y}</strong></p>`;

test('post date: only the one of the header, never from the content', () => {
  const fake = '<span class="poster-date">1/1/2000, 00:00</span>';
  const dated = (id: number, date: string) =>
    row(id, 'Ana', fake).replace(
      '<div class="postbody">',
      `<div class="postbody"><div class="poster-info"><div class="poster-link"><span class="poster-date">${date}</span></div></div>`
    );
  assert.deepEqual(
    parseTopicPage(page(dated(1, 'Hoje às 10:35') + row(2, 'Bia', fake))).posts,
    [
      { id: 1, author: 'Ana', date: 'Hoje às 10:35' },
      { id: 2, author: 'Bia' },
    ]
  );
});

test('page 1: 25 real posts, ads dropped, sorted', () => {
  const r = parseTopicPage(fixture('topic-page1.html'));
  assert.equal(r.posts.length, 25);
  assert.deepEqual(r.page, { current: 1, total: 3 });
  assert.ok(r.posts.every((p) => p.id > 0 && p.author));
  assert.ok(r.posts.every((p) => p.author !== 'Conteúdo patrocinado'));
  for (let i = 1; i < r.posts.length; i += 1) {
    assert.ok(r.posts[i].id > r.posts[i - 1].id);
  }
  assert.equal(r.posts[0].id, 2828);
  assert.equal(r.posts[0].author, 'Narrador Ficticio');
});

test('pages 2, 3 and an offset page', () => {
  const p2 = parseTopicPage(fixture('topic-page2.html'));
  assert.equal(p2.posts.length, 25);
  assert.deepEqual(p2.page, { current: 2, total: 3 });
  const p3 = parseTopicPage(fixture('topic-page3.html'));
  assert.equal(p3.posts.length, 1);
  assert.deepEqual(p3.page, { current: 3, total: 3 });
  const off = parseTopicPage(fixture('topic-offset37.html'));
  assert.equal(off.posts.length, 14);
});

test('page past the end and login page: no posts', () => {
  const end = parseTopicPage(
    '<html><body><div id="main">Nada</div></body></html>'
  );
  assert.deepEqual(end, { posts: [], page: null });
  const login = parseTopicPage(
    '<html><body><form action="/login" method="post"><input name="username"></form></body></html>'
  );
  assert.deepEqual(login, { posts: [], page: null });
});

test('id 0 and mismatched id/class are dropped', () => {
  const html = page(
    row(0, 'Conteúdo patrocinado') +
      row(7, 'Ana') +
      '<div id="p8" class="poster-row post--9"><div class="poster-user"><div class="poster-player">Bia</div></div></div>' +
      '<div id="p10" class="poster-row"><div class="poster-user"><div class="poster-player">Caio</div></div></div>'
  );
  assert.deepEqual(parseTopicPage(html).posts, [{ id: 7, author: 'Ana' }]);
});

test('entities, NFC, whitespace and length cap', () => {
  const html = page(
    row(1, 'Tom &amp; Jerry') +
      row(2, 'Jos&#233; &#x41;') +
      row(3, 'Jos&eacute;') +
      row(4, '  A \n  B  ') +
      row(5, 'X'.repeat(300)) +
      row(6, '   ') +
      row(7, '&amp;lt;')
  );
  const byId = new Map(parseTopicPage(html).posts.map((p) => [p.id, p.author]));
  assert.equal(byId.get(1), 'Tom & Jerry');
  assert.equal(byId.get(2), 'José A');
  assert.equal(byId.get(3), 'José'.normalize('NFC'));
  assert.equal(byId.get(3)?.length, 4);
  assert.equal(byId.get(4), 'A B');
  assert.equal(byId.get(5)?.length, 100);
  assert.equal(byId.has(6), false);
  assert.equal(byId.get(7), '&lt;'); // decoded once only
});

test('fake .poster-user inside the post content is ignored', () => {
  const fake =
    '<div class="poster-user"><div class="poster-player">Impostor</div></div>';
  const html = page(row(5, 'Real', fake));
  assert.deepEqual(parseTopicPage(html).posts, [{ id: 5, author: 'Real' }]);
  // A whole fake row inside the content is not a sibling row.
  const html2 = page(row(6, 'Real2', row(99, 'Falso')));
  assert.deepEqual(parseTopicPage(html2).posts, [{ id: 6, author: 'Real2' }]);
});

test('fake "Página X de Y" inside a post does not override the header', () => {
  const html = page(
    row(1, 'Ana', 'Página <strong>9</strong> de <strong>9</strong>'),
    pager(2, 5)
  );
  assert.deepEqual(parseTopicPage(html).page, { current: 2, total: 5 });
});

test('script/style/comment contents with <div> do not confuse the scan', () => {
  const html = page(
    '<script>var s="<div id=\\"p99\\" class=\\"poster-row post--99\\">"</script><!-- <div class="posts"> -->' +
      row(3, 'Ana')
  );
  assert.deepEqual(parseTopicPage(html).posts, [{ id: 3, author: 'Ana' }]);
});

test('length-changing lowercase chars do not shift later posts', () => {
  const wide = '\u0130'.repeat(40);
  const html = page(
    row(1, 'Ana', wide) +
      row(2, 'Bia', `<script>var a="${wide}"</script>${wide}`) +
      row(3, 'Cai', `<style>.x{}</style>${wide}`) +
      row(4, 'Duda')
  );
  assert.deepEqual(parseTopicPage(html).posts, [
    { id: 1, author: 'Ana' },
    { id: 2, author: 'Bia' },
    { id: 3, author: 'Cai' },
    { id: 4, author: 'Duda' },
  ]);
  // Same with a script before the rows and upper-case tags.
  const html2 = page(
    `${wide}<SCRIPT>var a="<div>"</SCRIPT>` + row(5, 'Eva') + row(6, 'Fê')
  );
  assert.deepEqual(parseTopicPage(html2).posts, [
    { id: 5, author: 'Eva' },
    { id: 6, author: 'Fê' },
  ]);
});

test('truncated HTML: keeps the complete rows only', () => {
  const full = page(row(1, 'Ana') + row(2, 'Bia'), pager(1, 1));
  const cut = full.slice(0, full.indexOf('id="p2"') + 120);
  const r = parseTopicPage(cut);
  assert.deepEqual(r.posts, [{ id: 1, author: 'Ana' }]);
  assert.deepEqual(
    parseTopicPage('<div class="posts"><div id="p1" cla').posts,
    []
  );
});

test('oversized input returns empty, fast', () => {
  const t0 = Date.now();
  const r = parseTopicPage('x'.repeat(3_000_000));
  assert.deepEqual(r, { posts: [], page: null });
  assert.ok(Date.now() - t0 < 500);
});

test('odd attributes: single quotes, unquoted, odd case, > in value', () => {
  const html =
    "<div CLASS='posts'><DIV ID=p4 class=\"poster-row post--4\" data-x=\"a>b\"><div class='poster-right'><div class='poster-user'><div class=poster-player><b>Zé</b></div></div></div></DIV></div>";
  assert.deepEqual(parseTopicPage(html).posts, [{ id: 4, author: 'Zé' }]);
});

test('page number: unsafe and absent', () => {
  assert.equal(
    parseTopicPage(page(row(1, 'A'), pager(1, 99999999999))).page,
    null
  );
  assert.equal(parseTopicPage(page(row(1, 'A'))).page, null);
  assert.equal(parseTopicPage(page(row(1, 'A'), pager(0, 3))).page, null);
});

test('duplicate ids collapse and unsafe ids are dropped', () => {
  const html = page(
    row(5, 'A') + row(5, 'B') + row('99999999999999999999', 'C')
  );
  assert.equal(parseTopicPage(html).posts.length, 1);
});

test('hostile input: deep nesting, unclosed tags, quote storms', () => {
  const t0 = Date.now();
  const deep = page('<div>'.repeat(200_000) + row(1, 'A'));
  assert.deepEqual(parseTopicPage(deep).posts, []);
  const unclosed = page(
    row(1, 'A').replace(
      '</div></div></div><div class="poster-user">',
      '<div class="poster-user">'
    )
  );
  parseTopicPage(unclosed);
  parseTopicPage('<a "'.repeat(100_000));
  parseTopicPage('<div '.repeat(100_000));
  parseTopicPage('<'.repeat(1_000_000));
  parseTopicPage(
    page('<div class="poster-row">'.repeat(50_000) + '</div>'.repeat(50_000))
  );
  const inUser =
    '<div class="posts"><div id="p3" class="poster-row post--3"><div class="poster-right"><div class="poster-user">' +
    '<div>'.repeat(100_000) +
    '</div></div></div>';
  assert.deepEqual(parseTopicPage(inUser).posts, []);
  assert.ok(Date.now() - t0 < 5000, `slow: ${Date.now() - t0} ms`);
});

test('never throws on garbage', () => {
  for (const x of [
    '',
    '<',
    '<div',
    '</div></div>',
    '\u0000\u0000',
    '<div class="posts">',
  ]) {
    assert.deepEqual(parseTopicPage(x).posts, []);
  }
  assert.deepEqual(parseTopicPage(undefined as unknown as string).posts, []);
});

if (failed) {
  console.error(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nall forumTopicPosts tests passed');
