/**
 * Feeds do portal: aplicação nos blocos, validador (auto + atalhos) e cache
 * do serviço com fetch/relógio injetados. Sem rede, sem banco.
 */
import assert from 'node:assert/strict';
import type {
  IPortalContent,
  IPortalOnlineBlock,
  IPortalNewsBlock,
  IPortalQuestsBlock,
  IPortalSpotlightBlock,
} from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import type { IForumOnlineSnapshot } from '../lib/forumOnline';
import {
  applyPortalFeeds,
  collectFeedKeys,
  hasOnlineBlock,
} from '../lib/portalFeedApply';
import {
  PORTAL_SHORTCUTS,
  parseFeedsQuery,
  type IForumTopicEntry,
  type IPortalFeedSnapshot,
} from '../lib/portalFeeds';
import { buildIndex } from '../lib/portalView';
import {
  sanitizePortalContent,
  validatePortalContent,
} from '../lib/portalValidate';
import { createFeedStore } from '../services/forumFeed.service';

let failed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const clone = (): IPortalContent => structuredClone(PORTAL_CONTENT);
const blockOf = <T>(c: IPortalContent, id: string) =>
  c.rows.flatMap((r) => r.blocks).find((b) => b?.id === id) as T;
const entry = (id: number, extra: Partial<IForumTopicEntry> = {}) => ({
  topicId: id,
  path: `/t${id}-x`,
  rawTitle: `[Aventura] - Tópico ${id}`,
  author: 'Nocturne',
  category: 'Reino Luvret',
  excerpt: 'Uma fenda surgiu ao norte e o destacamento precisa de reforços.',
  lastPostAt: '2026-12-04T01:30:00.000Z',
  ...extra,
});
const snap = (
  feed: 'recentes' | 'noticias',
  entries: IForumTopicEntry[]
): IPortalFeedSnapshot => ({
  feed,
  entries,
  fetchedAt: '2026-12-04T00:00:00.000Z',
});
const auto = (
  c: IPortalContent,
  id: string,
  source: Record<string, unknown>
) => {
  const b = blockOf<{ source: unknown }>(c, id);
  b.source = {
    mode: 'auto',
    feed: 'recentes',
    limit: 10,
    exclude: [],
    ...source,
  };
  return c;
};
const quests = (c: IPortalContent) =>
  blockOf<IPortalQuestsBlock>(c, 'aventuras');
const news = (c: IPortalContent) => blockOf<IPortalNewsBlock>(c, 'avisos');

async function main() {
  await test('seed: sem atalhos por padrão e atalhos com rótulos fixos', () => {
    assert.equal(quests(PORTAL_CONTENT).shortcuts, undefined);
    assert.equal(PORTAL_SHORTCUTS.mine.href, '/search?search_id=egosearch');
    assert.equal(PORTAL_SHORTCUTS.mine.label, 'Encontrar minhas mensagens');
    assert.equal(PORTAL_SHORTCUTS.unanswered.label, 'Tópicos sem resposta');
    assert.ok(validatePortalContent(PORTAL_CONTENT).ok);
  });

  await test('dois blocos quests coexistem: manual + automático com atalhos', () => {
    const c = clone();
    const original = quests(c);
    const dup = structuredClone(original);
    dup.id = 'ultimas-postagens';
    dup.heading.title = 'Últimas postagens';
    dup.heading.indexTitle = 'Últimas postagens';
    dup.items.forEach((item, i) => (item.id = `dup-quest-${i}`));
    dup.source = {
      mode: 'auto',
      feed: 'recentes',
      limit: 10,
      exclude: [],
    };
    dup.shortcuts = ['mine', 'unanswered'];
    const row = c.rows.find((r) => r.blocks.includes(original))!;
    c.rows.push({ id: 'linha-extra', kind: 'single', blocks: [dup] });
    assert.ok(row);
    assert.ok(validatePortalContent(c).ok);
    // sanitize keeps both
    const safe = sanitizePortalContent(c);
    assert.equal(
      safe.rows.flatMap((r) => r.blocks).filter((b) => b?.type === 'quests')
        .length,
      2
    );
    // a second AUTO block with the same feed: same item ids, in different blocks
    const dup2 = structuredClone(dup);
    dup2.id = 'ultimas-2';
    dup2.items.forEach((item, i) => (item.id = `dup2-quest-${i}`));
    c.rows.push({ id: 'linha-extra-2', kind: 'single', blocks: [dup2] });
    assert.ok(validatePortalContent(c).ok);
    const out = applyPortalFeeds(c, {
      recentes: snap('recentes', [entry(1), entry(2)]),
    });
    const all = out.rows
      .flatMap((r) => r.blocks)
      .filter((b): b is IPortalQuestsBlock => b?.type === 'quests');
    assert.equal(all[0].items[0].id, original.items[0].id); // manual intact
    assert.equal(all[1].items[0].id, 'forum-t1');
    assert.equal(all[2].items[0].id, 'forum-t1');
    // "Ver todas" is per block
    assert.equal(buildIndex(all[0]).items.length, original.items.length);
    assert.equal(buildIndex(all[1]).items.length, 2);
    assert.equal(buildIndex(all[1]).title, 'Últimas postagens');
    // anchors: same block id twice is refused
    dup2.id = 'ultimas-postagens';
    assert.ok(!validatePortalContent(c).ok);
  });

  await test('apply: manual fica intocado (mesma referência)', () => {
    const c = clone();
    assert.equal(
      applyPortalFeeds(c, { recentes: snap('recentes', [entry(1)]) }),
      c
    );
  });

  await test('apply: auto substitui os itens; título limpo, status = região, sem imagem', () => {
    const c = auto(clone(), 'aventuras', {});
    const out = applyPortalFeeds(c, {
      recentes: snap('recentes', [entry(1), entry(2)]),
    });
    const items = quests(out).items;
    assert.equal(items.length, 2);
    assert.equal(items[0].title, 'Tópico 1');
    assert.equal(items[0].status, 'Reino Luvret');
    assert.equal(items[0].href, '/t1-x');
    assert.equal(items[0].image, undefined);
    assert.ok(items[0].copy.includes('Aberta por Nocturne'));
    // input untouched
    assert.equal(quests(c).items.length, 3);
  });

  await test('apply: snapshot nulo ou 0 itens após o filtro mantém a reserva', () => {
    const c = auto(clone(), 'aventuras', { exclude: [1] });
    assert.equal(applyPortalFeeds(c, { recentes: null }), c);
    assert.equal(applyPortalFeeds(c, {}), c);
    const out = applyPortalFeeds(c, { recentes: snap('recentes', [entry(1)]) });
    assert.equal(quests(out).items.length, 3);
    assert.equal(quests(out).items[0].id, quests(c).items[0].id);
  });

  await test('apply: exclude e limit', () => {
    const c = auto(clone(), 'aventuras', { limit: 2, exclude: [2] });
    const out = applyPortalFeeds(c, {
      recentes: snap(
        'recentes',
        [1, 2, 3, 4].map((n) => entry(n))
      ),
    });
    assert.deepEqual(
      quests(out).items.map((i) => i.id),
      ['forum-t1', 'forum-t3']
    );
  });

  await test('apply: imagens estáveis por id; sem imagens nada de image', () => {
    const images = [
      '/portal/rift.webp',
      '/portal/ruin.webp',
      '/portal/bandit.webp',
    ];
    const c = auto(clone(), 'aventuras', { images, symbol: '✧' });
    const s = { recentes: snap('recentes', [entry(4), entry(5), entry(7)]) };
    const a = quests(applyPortalFeeds(c, s)).items;
    const b = quests(applyPortalFeeds(c, s)).items;
    assert.deepEqual(
      a.map((i) => i.image),
      b.map((i) => i.image)
    );
    assert.equal(a[0].image, images[4 % 3]);
    assert.equal(a[2].image, images[7 % 3]);
    assert.equal(a[0].symbol, '✧');
  });

  await test('apply: notícias com data no fuso de São Paulo', () => {
    const c = auto(clone(), 'avisos', { feed: 'noticias' });
    // 01:30Z do dia 4 ainda é dia 3 em GMT-3
    const out = applyPortalFeeds(c, {
      noticias: snap('noticias', [entry(9, { rawTitle: 'Aviso' })]),
    });
    assert.equal(news(out).items[0].date, '03/12/2026');
    assert.equal(news(out).items[0].title, 'Aviso');
  });

  await test('apply: feed errado para o tipo do bloco é ignorado', () => {
    const c = auto(clone(), 'aventuras', { feed: 'noticias' });
    assert.equal(
      applyPortalFeeds(c, { noticias: snap('noticias', [entry(1)]) }),
      c
    );
  });

  await test('collectFeedKeys', () => {
    assert.deepEqual(collectFeedKeys(PORTAL_CONTENT), []);
    const c = auto(auto(clone(), 'aventuras', {}), 'avisos', {
      feed: 'noticias',
    });
    assert.deepEqual(collectFeedKeys(c).sort(), ['noticias', 'recentes']);
  });

  await test('índice "Ver todas": item do feed tem botão Ler no fórum; manual não', () => {
    const c = auto(clone(), 'aventuras', {});
    const out = applyPortalFeeds(c, { recentes: snap('recentes', [entry(1)]) });
    assert.deepEqual(buildIndex(quests(out)).items[0].action, {
      label: 'Ler no fórum',
      href: '/t1-x',
    });
    assert.equal(buildIndex(quests(PORTAL_CONTENT)).items[0].action, undefined);
  });

  // ---- validator
  const ok = (c: unknown) => validatePortalContent(c);
  const failsAt = (c: unknown, path: string) => {
    const r = ok(c);
    return !r.ok && r.errors.some((e) => e.path.endsWith(path));
  };

  await test('validador: aceita auto válido (com e sem imagens)', () => {
    assert.ok(ok(auto(clone(), 'aventuras', {})).ok);
    assert.ok(
      ok(
        auto(clone(), 'aventuras', {
          images: ['/portal/rift.webp'],
          symbol: '⚔',
          exclude: [393, 7],
        })
      ).ok
    );
    assert.ok(ok(auto(clone(), 'avisos', { feed: 'noticias' })).ok);
  });

  await test('validador: recusa auto inválido', () => {
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { feed: 'noticias' }), 'source.feed')
    );
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { feed: 'aventuras' }), 'source.feed')
    );
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { limit: 0 }), 'source.limit')
    );
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { limit: 21 }), 'source.limit')
    );
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { exclude: [1, 1] }), 'source.exclude')
    );
    assert.ok(
      failsAt(
        auto(clone(), 'aventuras', {
          exclude: Array.from({ length: 51 }, (_, i) => i + 1),
        }),
        'source.exclude'
      )
    );
    assert.ok(
      failsAt(
        auto(clone(), 'aventuras', { images: ['https://x.com/a.png'] }),
        'source.images[0]'
      )
    );
    assert.ok(
      failsAt(
        auto(clone(), 'aventuras', {
          images: Array(7).fill('/portal/rift.webp'),
        }),
        'source.images'
      )
    );
    assert.ok(
      failsAt(auto(clone(), 'aventuras', { extra: 1 }), 'source.extra')
    );
    assert.ok(
      failsAt(
        auto(clone(), 'avisos', { feed: 'noticias', symbol: 'x' }),
        'source.symbol'
      )
    );
    // auto em bloco que não aceita
    assert.ok(
      failsAt(auto(clone(), 'personagens', { feed: 'noticias' }), 'source.mode')
    );
  });

  await test('validador: atalhos', () => {
    const c = clone();
    quests(c).shortcuts = [];
    assert.ok(ok(c).ok);
    delete quests(c).shortcuts;
    assert.ok(ok(c).ok);
    quests(c).shortcuts = ['mine', 'mine'];
    assert.ok(failsAt(c, 'shortcuts'));
    (quests(c) as { shortcuts: unknown }).shortcuts = ['newposts'];
    assert.ok(failsAt(c, 'shortcuts'));
  });

  await test('tolerante: auto inválido vira manual sem derrubar a home', () => {
    const c = auto(clone(), 'aventuras', { limit: 99 });
    quests(c).items[0].title = 'Marca única';
    const out = sanitizePortalContent(c);
    assert.notEqual(out, PORTAL_CONTENT);
    assert.deepEqual(quests(out).source, { mode: 'manual' });
    assert.equal(quests(out).items[0].title, 'Marca única');
  });

  await test('tolerante: auto válido é mantido; atalho desconhecido é descartado', () => {
    const c = auto(clone(), 'aventuras', {});
    (quests(c) as { shortcuts: unknown }).shortcuts = ['mine', 'x', 'mine'];
    const out = sanitizePortalContent(c);
    assert.equal(quests(out).source.mode, 'auto');
    assert.deepEqual(quests(out).shortcuts, ['mine']);
  });

  // ---- cache
  const RSS = (n: number) =>
    `<rss><channel>${Array.from(
      { length: n },
      (_, i) =>
        `<item><title>T${i}</title><link>https://f.test/t${i + 1}-a</link><pubDate>Fri, 04 Dec 2026 00:20:17 GMT</pubDate></item>`
    ).join('')}</channel></rss>`;
  const xmlRes = (body: string, type = 'application/rss+xml') =>
    new Response(body, { status: 200, headers: { 'content-type': type } });

  function harness(responder: () => Promise<Response>) {
    let t = 1_000_000;
    let calls = 0;
    const urls: string[] = [];
    const store = createFeedStore({
      origin: 'https://f.test',
      now: () => t,
      fetchImpl: ((url: string, init: RequestInit) => {
        calls += 1;
        urls.push(url);
        assert.equal(init.redirect, 'error');
        return responder();
      }) as unknown as typeof fetch,
    });
    return {
      store,
      advance: (ms: number) => (t += ms),
      calls: () => calls,
      urls,
    };
  }
  const get = (h: ReturnType<typeof harness>, wait = 200) =>
    h.store.getSnapshots(['recentes'], { waitMs: wait });

  await test('cache: busca fria, depois fresco sem nova busca; URL vem da tabela', async () => {
    const h = harness(async () => xmlRes(RSS(3)));
    const a = await get(h);
    assert.equal(a.recentes?.entries.length, 3);
    await get(h);
    assert.equal(h.calls(), 1);
    assert.deepEqual(h.urls, ['https://f.test/rss']);
  });

  await test('cache: velho devolve o antigo e atualiza em segundo plano', async () => {
    let n = 2;
    const h = harness(async () => xmlRes(RSS(n)));
    await get(h);
    n = 4;
    h.advance(11 * 60_000);
    const stale = await get(h);
    assert.equal(stale.recentes?.entries.length, 2);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal((await get(h)).recentes?.entries.length, 4);
    assert.equal(h.calls(), 2);
  });

  await test('cache: falha mantém o último bom e espera 60 s para tentar de novo', async () => {
    let fail = false;
    const h = harness(async () => {
      if (fail) throw new Error('fora do ar');
      return xmlRes(RSS(2));
    });
    await get(h);
    fail = true;
    h.advance(11 * 60_000);
    assert.equal((await get(h)).recentes?.entries.length, 2);
    await new Promise((r) => setTimeout(r, 20));
    const after = h.calls();
    h.advance(30_000);
    await get(h);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(h.calls(), after);
    h.advance(31_000);
    await get(h);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(h.calls(), after + 1);
  });

  await test('cache: último bom some após 24 h', async () => {
    let fail = false;
    const h = harness(async () => {
      if (fail) throw new Error('x');
      return xmlRes(RSS(2));
    });
    await get(h);
    fail = true;
    h.advance(25 * 60 * 60_000);
    assert.equal((await get(h)).recentes, null);
  });

  await test('cache: single-flight', async () => {
    const h = harness(
      () => new Promise((r) => setTimeout(() => r(xmlRes(RSS(1))), 30))
    );
    await Promise.all([get(h, 500), get(h, 500), get(h, 500)]);
    assert.equal(h.calls(), 1);
  });

  await test('cache: partida fria lenta devolve null no waitMs e a busca continua', async () => {
    const h = harness(
      () => new Promise((r) => setTimeout(() => r(xmlRes(RSS(1))), 80))
    );
    assert.equal((await get(h, 10)).recentes, null);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal((await get(h, 10)).recentes?.entries.length, 1);
    assert.equal(h.calls(), 1);
  });

  await test('cache: não-XML, grande demais e sem itens contam como falha', async () => {
    for (const make of [
      () => xmlRes('<html></html>', 'text/html'),
      () => xmlRes(`<rss>${'x'.repeat(1024 * 1024 + 10)}</rss>`),
      () => xmlRes('<rss><channel></channel></rss>'),
      () =>
        new Response('', {
          status: 500,
          headers: { 'content-type': 'application/xml' },
        }),
    ]) {
      const h = harness(async () => make());
      assert.equal((await get(h)).recentes, null);
    }
  });

  await test('cache: origem não-https nunca busca', async () => {
    let calls = 0;
    const store = createFeedStore({
      origin: 'http://f.test',
      now: () => 1,
      fetchImpl: (async () => {
        calls += 1;
        return xmlRes(RSS(1));
      }) as unknown as typeof fetch,
    });
    assert.equal(
      (await store.getSnapshots(['recentes'], { waitMs: 50 })).recentes,
      null
    );
    assert.equal(calls, 0);
  });

  // ── Spotlight ("Mesa da trama") ─────────────────────────────────
  const mesa = (
    kind: 'single' | 'pair',
    recent: Partial<IPortalSpotlightBlock['recent']> = {}
  ): IPortalContent => {
    const c = clone();
    const block: IPortalSpotlightBlock = {
      id: 'mesa',
      type: 'spotlight',
      plot: { show: true, label: 'Trama', title: 'T', text: 'x' },
      recent: {
        show: true,
        label: 'Mensagens',
        feed: 'recentes',
        limit: 4,
        pairLimit: 2,
        exclude: [],
        ...recent,
      },
      ads: { show: false, label: 'Anúncios' },
      items: [],
    };
    c.rows = [
      ...c.rows,
      {
        id: 'linha-mesa',
        kind,
        blocks: kind === 'pair' ? [block, c.rows[0].blocks[0]] : [block],
      },
    ];
    return c;
  };
  const mesaOf = (c: IPortalContent) =>
    blockOf<IPortalSpotlightBlock>(c, 'mesa');
  const five = [1, 2, 3, 4, 5].map((n) => entry(n));

  await test('spotlight: preenche posts com limit, exclude, título limpo e data GMT-3', () => {
    const input = mesa('single', { exclude: [2] });
    const out = applyPortalFeeds(input, { recentes: snap('recentes', five) });
    const posts = mesaOf(out).recent.posts!;
    assert.deepEqual(
      posts.map((p) => p.id),
      ['forum-t1', 'forum-t3', 'forum-t4', 'forum-t5']
    );
    assert.equal(posts[0].title, 'Tópico 1');
    assert.equal(posts[0].href, '/t1-x');
    assert.equal(posts[0].author, 'Nocturne');
    assert.equal(posts[0].category, 'Reino Luvret');
    // 2026-12-04T01:30Z is 03/12 22:30 in GMT-3
    assert.equal(posts[0].when, '03/12/2026 às 22:30');
  });

  await test('spotlight: linha dupla usa pairLimit (padrão 3 sem ele)', () => {
    const snaps = { recentes: snap('recentes', five) };
    assert.equal(
      mesaOf(applyPortalFeeds(mesa('pair'), snaps)).recent.posts!.length,
      2
    );
    assert.equal(
      mesaOf(applyPortalFeeds(mesa('pair', { pairLimit: undefined }), snaps))
        .recent.posts!.length,
      3
    );
    assert.equal(
      mesaOf(applyPortalFeeds(mesa('single', { limit: 20 }), snaps)).recent
        .posts!.length,
      5
    );
  });

  await test('spotlight: snapshot nulo ou ausente deixa posts sem valor', () => {
    for (const snaps of [{ recentes: null }, {}]) {
      const input = mesa('single');
      const out = applyPortalFeeds(input, snaps);
      assert.equal(out, input);
      assert.equal(mesaOf(out).recent.posts, undefined);
    }
  });

  await test('spotlight: collectFeedKeys só com recent.show; entrada intacta', () => {
    assert.deepEqual(collectFeedKeys(mesa('single')), ['recentes']);
    assert.deepEqual(collectFeedKeys(mesa('single', { show: false })), []);
    const input = mesa('single');
    const before = structuredClone(input);
    const out = applyPortalFeeds(input, { recentes: snap('recentes', five) });
    assert.deepEqual(input, before);
    assert.notEqual(out, input);
    assert.equal(
      mesaOf(
        applyPortalFeeds(mesa('single', { show: false }), {
          recentes: snap('recentes', five),
        })
      ).recent.posts,
      undefined
    );
  });

  await test('spotlight: posts derivados nunca passam no estrito', () => {
    const out = applyPortalFeeds(mesa('single'), {
      recentes: snap('recentes', five),
    });
    assert.equal(validatePortalContent(out).ok, false);
    assert.equal(validatePortalContent(mesa('single')).ok, true);
  });

  // ---- online ("Quem está no fórum")
  const people = (n: number, from = 1) =>
    Array.from({ length: n }, (_, i) => ({
      userId: from + i,
      name: `Jogador ${from + i}`,
      groupId: 2,
    }));
  const onlineSnap = (
    extra: Partial<IForumOnlineSnapshot> = {}
  ): IForumOnlineSnapshot => ({
    total: 40,
    registered: 30,
    hidden: 2,
    guests: 8,
    now: people(30),
    last24h: people(45),
    record: { count: 48, when: '03/02/2024, 15:21' },
    members: 1234,
    posts: 56789,
    fetchedAt: '2026-12-04T00:00:00.000Z',
    ...extra,
  });
  const onlineBlock = (
    extra: Partial<IPortalOnlineBlock> = {}
  ): IPortalOnlineBlock => ({
    id: 'online',
    type: 'online',
    heading: {
      icon: '◈',
      title: 'Quem está no fórum',
      action: '',
      indexTitle: '',
    },
    show: { now: true, last24h: true, record: true, totals: true },
    limit: 20,
    ...extra,
  });
  const withOnline = (
    kind: 'single' | 'pair',
    extra: Partial<IPortalOnlineBlock> = {}
  ) => {
    const c = clone();
    const block = onlineBlock(extra);
    c.rows = [
      ...c.rows,
      {
        id: 'linha-online',
        kind,
        blocks: kind === 'pair' ? [block, c.rows[0].blocks[0]] : [block],
      },
    ];
    return c;
  };
  const onlineOf = (c: IPortalContent) =>
    blockOf<IPortalOnlineBlock>(c, 'online');

  await test('online: o snapshot é anexado ao bloco e cortado pelo limit só em "agora"', () => {
    const input = withOnline('single', { limit: 5 });
    const before = structuredClone(input);
    const out = applyPortalFeeds(input, {}, onlineSnap());
    assert.deepEqual(input, before);
    assert.notEqual(out, input);
    const s = onlineOf(out).snapshot!;
    assert.equal(s.now.length, 5);
    assert.deepEqual(
      s.now.map((u) => u.userId),
      [1, 2, 3, 4, 5]
    );
    // the 24 h list is not cut by `limit`
    assert.equal(s.last24h.length, 45);
    // the counts and the fetch time stay untouched
    assert.equal(s.total, 40);
    assert.equal(s.registered, 30);
    assert.equal(s.hidden, 2);
    assert.equal(s.guests, 8);
    assert.equal(s.fetchedAt, '2026-12-04T00:00:00.000Z');
    assert.deepEqual(s.record, { count: 48, when: '03/02/2024, 15:21' });
    assert.equal(s.members, 1234);
    assert.equal(s.posts, 56789);
  });

  await test('online: parte desligada não leva dados; contagens do topo ficam', () => {
    const out = applyPortalFeeds(
      withOnline('single', {
        show: { now: false, last24h: false, record: false, totals: false },
      }),
      {},
      onlineSnap()
    );
    const s = onlineOf(out).snapshot!;
    assert.deepEqual(s.now, []);
    assert.deepEqual(s.last24h, []);
    assert.equal(s.record, null);
    assert.equal(s.members, null);
    assert.equal(s.posts, null);
    assert.equal(s.total, 40);
    assert.equal(s.registered, 30);
    assert.equal(s.guests, 8);
  });

  await test('online: sem snapshot o bloco fica como está ("sem dados")', () => {
    const input = withOnline('single');
    assert.equal(applyPortalFeeds(input, {}, null), input);
    assert.equal(applyPortalFeeds(input, {}), input);
    assert.equal(applyPortalFeeds(input, { recentes: null }, undefined), input);
    assert.equal(onlineOf(input).snapshot, undefined);
  });

  await test('online: linha dupla recebe o mesmo snapshot', () => {
    const out = applyPortalFeeds(withOnline('pair'), {}, onlineSnap());
    assert.equal(onlineOf(out).snapshot?.now.length, 20);
    // the other block of the pair row is untouched
    assert.deepEqual(
      out.rows[out.rows.length - 1].blocks[1],
      clone().rows[0].blocks[0]
    );
  });

  await test('online: collectFeedKeys ignora o bloco; hasOnlineBlock o encontra', () => {
    assert.deepEqual(
      collectFeedKeys(withOnline('single')),
      collectFeedKeys(clone())
    );
    assert.equal(hasOnlineBlock(clone()), false);
    assert.equal(hasOnlineBlock(withOnline('single')), true);
    assert.equal(hasOnlineBlock(withOnline('pair')), true);
  });

  await test('online: snapshot derivado nunca passa no estrito', () => {
    const out = applyPortalFeeds(withOnline('single'), {}, onlineSnap());
    assert.equal(validatePortalContent(out).ok, false);
    assert.equal(validatePortalContent(withOnline('single')).ok, true);
    // and the tolerant read strips it
    const safe = sanitizePortalContent(out);
    assert.notEqual(safe, PORTAL_CONTENT);
    assert.equal(onlineOf(safe).snapshot, undefined);
  });

  await test('rota de feeds: parseFeedsQuery aceita feeds e online, com refresh', () => {
    const q = (s: string) => parseFeedsQuery(new URLSearchParams(s));
    assert.deepEqual(q('feed=online'), {
      ok: true,
      feed: 'online',
      refresh: false,
    });
    assert.deepEqual(q('feed=online&refresh=1'), {
      ok: true,
      feed: 'online',
      refresh: true,
    });
    assert.deepEqual(q('feed=recentes&refresh=1'), {
      ok: true,
      feed: 'recentes',
      refresh: true,
    });
    assert.deepEqual(q('feed=noticias&refresh=0'), {
      ok: true,
      feed: 'noticias',
      refresh: false,
    });
    for (const bad of [
      '',
      'feed=outro',
      'feed=ONLINE',
      'feed=online&x=1',
      'feed=online&url=http://x',
      'refresh=1',
    ]) {
      const r = q(bad);
      assert.equal(r.ok, false, bad);
    }
    const msg = q('feed=x');
    assert.ok(!msg.ok && msg.error.includes('online'));
  });

  if (failed > 0) {
    console.error(`\n${failed} teste(s) falharam`);
    process.exit(1);
  }
}

void main();
