/**
 * The panel side of the forum-fed blocks: schema (Manual | Automático by
 * `source.mode`), the defaults an automatic block is born with, switching
 * back and forth keeping the config, hiding topics and the summaries.
 * Pure: no React, no network. `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import type {
  IPortalContent,
  IPortalNewsBlock,
  IPortalQuestsBlock,
} from '../db/portal/portal';
import { visibleFields } from '../lib/formSchema/eval';
import {
  applyPatches,
  createFormStash,
  planChange,
} from '../lib/formSchema/change';
import type { FormValue } from '../lib/formSchema/types';
import { PORTAL_CONTENT } from '../lib/portalContent';
import type { IForumTopicEntry } from '../lib/portalFeeds';
import { spotlightHomeLimit } from '../lib/portalFeedApply';
import { validatePortalContent } from '../lib/portalValidate';
import {
  AUTO_TITLES,
  ageLabel,
  asAutoBlock,
  autoSourceFor,
  feedView,
  includedTopicIds,
  onlineLines,
  originOf,
  quantityNote,
  readOnlineBody,
  refreshNotice,
  syncAutoSymbol,
  toggleExclude,
  topicWhen,
} from '../components/PortalEditor/feedSource';
import { readTopicsBody } from '../components/PortalEditor/ForumPreview/useFeedPreview';
import { makeBlank } from '../components/PortalEditor/rows';
import { PORTAL_BLOCK_SCHEMAS } from '../components/PortalEditor/schemas';

const ONLINE_SNAPSHOT = {
  total: 14,
  registered: 9,
  hidden: 1,
  guests: 4,
  now: [{ userId: 2, name: 'Ana', groupId: null }],
  last24h: [{ userId: 2, name: 'Ana', groupId: null }],
  record: { count: 87, when: 'Sáb 12 Out 2024 - 21:14' },
  members: 1284,
  posts: 96310,
  fetchedAt: '2026-12-05T17:32:00.000Z',
};

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL - ${name}\n`, e);
  }
};

const errorsOf = (c: IPortalContent) => {
  const result = validatePortalContent(c);
  return result.ok ? [] : result.errors;
};
const content = (): IPortalContent => structuredClone(PORTAL_CONTENT);
const blocks = (c: IPortalContent) => c.rows.flatMap((r) => r.blocks);
const quests = () =>
  blocks(content()).find((b) => b?.type === 'quests') as IPortalQuestsBlock;
const news = () =>
  blocks(content()).find((b) => b?.type === 'news') as IPortalNewsBlock;
const asData = (block: object) => block as unknown as FormValue;
const keys = (type: 'quests' | 'news', data: FormValue) =>
  visibleFields(PORTAL_BLOCK_SCHEMAS[type], data).map((f) => f.key);
const sourceKeys = (type: 'quests' | 'news', source: FormValue) =>
  visibleFields(
    PORTAL_BLOCK_SCHEMAS[type].properties!.source,
    source,
    PORTAL_BLOCK_SCHEMAS[type]
  ).map((f) => f.key);

// ── defaults ────────────────────────────────────────────────────────

test('autoSourceFor: feed per type, 10 topics, nothing hidden, block icon', () => {
  const q = quests();
  assert.deepEqual(autoSourceFor(q), {
    mode: 'auto',
    feed: 'recentes',
    limit: 10,
    exclude: [],
    images: [],
    symbol: q.heading.icon,
  });
  // News rows have no symbol (the validator refuses it).
  assert.deepEqual(autoSourceFor(news()), {
    mode: 'auto',
    feed: 'noticias',
    limit: 10,
    exclude: [],
    images: [],
  });
});

test('asAutoBlock: own title, shortcuts on (quests), valid for the validator', () => {
  const q = asAutoBlock(quests());
  assert.equal(q.heading.title, AUTO_TITLES.quests);
  assert.equal(q.heading.indexTitle, AUTO_TITLES.quests);
  assert.deepEqual(q.shortcuts, ['mine', 'unanswered']);
  const n = asAutoBlock(news());
  assert.equal(n.heading.title, 'Notícias');
  assert.equal('shortcuts' in n, false);
  for (const block of [q, n]) {
    const c = content();
    c.rows = [{ id: 'linha-teste', kind: 'single', blocks: [block] }];
    // The other blocks are gone; only this block's own errors matter.
    const own = errorsOf(c).filter((e) =>
      e.path.startsWith('rows[0].blocks[0]')
    );
    assert.deepEqual(own, [], block.type);
  }
});

// ── the schema ──────────────────────────────────────────────────────

test('schema: Manual shows the list then the shortcuts; Automático the reverse', () => {
  const manual = asData(quests());
  assert.deepEqual(keys('quests', manual), [
    'heading',
    'source',
    'items',
    'shortcuts',
  ]);
  const auto = asData({ ...quests(), source: autoSourceFor(quests()) });
  assert.deepEqual(keys('quests', auto), [
    'heading',
    'source',
    'shortcuts',
    'items',
  ]);
  assert.deepEqual(keys('news', asData(news())), [
    'heading',
    'source',
    'items',
  ]);
});

test('schema: the origin reveals the automatic fields (the stored symbol stays hidden)', () => {
  assert.deepEqual(sourceKeys('quests', { mode: 'manual' }), ['mode']);
  assert.deepEqual(
    sourceKeys('quests', autoSourceFor(quests()) as unknown as FormValue),
    ['mode', 'feed', 'limit', 'exclude', 'images', 'symbol']
  );
  assert.deepEqual(
    sourceKeys('news', autoSourceFor(news()) as unknown as FormValue),
    ['mode', 'feed', 'limit', 'exclude', 'images']
  );
});

test('schema: the reserve is the same list, retitled', () => {
  const titleOf = (data: FormValue) =>
    visibleFields(PORTAL_BLOCK_SCHEMAS.quests, data).find(
      (f) => f.key === 'items'
    )!.schema;
  const manual = titleOf(asData(quests()));
  const auto = titleOf(
    asData({ ...quests(), source: autoSourceFor(quests()) })
  );
  assert.equal(manual.title, 'Aventuras');
  assert.equal(manual['ui:collapsed'], undefined);
  assert.equal(auto.title, 'Itens de reserva');
  assert.equal(auto['ui:collapsed'], true);
  assert.equal(auto.minItems, 1);
});

// ── switching the origin ─────────────────────────────────────────────

function switchMode(
  block: IPortalQuestsBlock | IPortalNewsBlock,
  mode: 'manual' | 'auto',
  stash = createFormStash()
) {
  const plan = planChange({
    schema: PORTAL_BLOCK_SCHEMAS[block.type],
    data: asData(block),
    stash: stash.get(),
    scope: block.id,
    path: ['source', 'mode'],
    value: mode,
  });
  stash.set(plan.stash);
  return {
    plan,
    block: applyPatches(block, plan.patches) as typeof block,
  };
}

test('Manual -> Automático writes the defaults; announces what appeared', () => {
  const { plan, block } = switchMode(quests(), 'auto');
  assert.deepEqual(block.source, {
    mode: 'auto',
    feed: 'recentes',
    limit: 10,
    exclude: [],
    images: [],
  });
  // The hidden `symbol` is not announced; the rest is.
  assert.deepEqual(plan.revealed, [
    'Fonte',
    'Quantidade',
    'Agora no fórum',
    'Artes',
  ]);
  // The symbol follows the block icon right after (the editor's `edit` does it).
  const c = content();
  const at = c.rows.findIndex((r) => r.blocks.some((b) => b?.id === block.id));
  const side = c.rows[at].blocks.findIndex((b) => b?.id === block.id);
  c.rows[at].blocks[side] = block;
  const synced = syncAutoSymbol(c, `rows.${at}.blocks.${side}.source.mode`);
  const after = synced.rows[at].blocks[side] as IPortalQuestsBlock;
  assert.equal(
    after.source.mode === 'auto' && after.source.symbol,
    block.heading.icon
  );
});

test('Automático -> Manual leaves only {mode}, and the config comes back', () => {
  const stash = createFormStash();
  const first = switchMode(news(), 'auto', stash).block;
  const tuned = {
    ...first,
    source: {
      ...autoSourceFor(first),
      limit: 7,
      exclude: [316, 12],
      images: ['/portal/hero.webp'],
    },
  };
  const manual = switchMode(tuned, 'manual', stash).block;
  assert.deepEqual(manual.source, { mode: 'manual' });
  // The reserve items were never touched.
  assert.deepEqual(manual.items, tuned.items);
  const again = switchMode(manual, 'auto', stash).block;
  assert.deepEqual(again.source, {
    mode: 'auto',
    feed: 'noticias',
    limit: 7,
    exclude: [316, 12],
    images: ['/portal/hero.webp'],
  });
});

test('the stash is per block: another block gets the defaults', () => {
  const stash = createFormStash();
  const a = switchMode(news(), 'auto', stash).block;
  switchMode(
    { ...a, source: { ...autoSourceFor(a), limit: 3 } },
    'manual',
    stash
  );
  const other = { ...news(), id: 'noticias-2' };
  assert.equal(
    (switchMode(other, 'auto', stash).block.source as { limit: number }).limit,
    10
  );
});

test('a switched block is accepted by the strict validator', () => {
  for (const make of [quests, news]) {
    const { block } = switchMode(make(), 'auto');
    const c = content();
    const at = c.rows.findIndex((r) =>
      r.blocks.some((b) => b?.type === block.type)
    );
    const side = c.rows[at].blocks.findIndex((b) => b?.type === block.type);
    c.rows[at].blocks[side] = block;
    const synced = syncAutoSymbol(c, `rows.${at}.blocks.${side}.source.mode`);
    assert.deepEqual(
      errorsOf(synced).filter((e) => e.path.includes('.source')),
      [],
      block.type
    );
  }
});

// ── symbol in step with the icon ─────────────────────────────────────

test('syncAutoSymbol: follows the icon, ignores manual blocks and other paths', () => {
  const c = content();
  const at = c.rows.findIndex((r) =>
    r.blocks.some((b) => b?.type === 'quests')
  );
  const side = c.rows[at].blocks.findIndex((b) => b?.type === 'quests');
  const base = `rows.${at}.blocks.${side}`;
  assert.equal(
    syncAutoSymbol(c, `${base}.heading.icon`),
    c,
    'manual: untouched'
  );
  const block = c.rows[at].blocks[side] as IPortalQuestsBlock;
  c.rows[at].blocks[side] = { ...block, source: autoSourceFor(block) };
  assert.equal(syncAutoSymbol(c, `${base}.heading.title`), c, 'other path');
  assert.equal(syncAutoSymbol(c, `${base}.heading.icon`), c, 'already in step');
  (c.rows[at].blocks[side] as IPortalQuestsBlock).heading.icon = '✦';
  const next = syncAutoSymbol(c, `${base}.heading.icon`);
  const synced = next.rows[at].blocks[side] as IPortalQuestsBlock;
  assert.equal(synced.source.mode === 'auto' && synced.source.symbol, '✦');
  // The input is untouched.
  assert.notEqual(next, c);
  assert.notEqual(
    (c.rows[at].blocks[side] as IPortalQuestsBlock).source.mode === 'auto' &&
      (
        c.rows[at].blocks[side] as IPortalQuestsBlock & {
          source: { symbol?: string };
        }
      ).source.symbol,
    '✦'
  );
});

// ── summaries ───────────────────────────────────────────────────────

test('originOf: the tag and the summary of the tree', () => {
  const q = quests();
  assert.deepEqual(originOf(q), {
    mode: 'manual',
    tag: 'Manual',
    summary: `Manual · ${q.items.length} itens`,
  });
  assert.equal(
    originOf({ ...q, items: q.items.slice(0, 1) })!.summary,
    'Manual · 1 item'
  );
  const auto = { ...q, source: { ...autoSourceFor(q), limit: 8 } };
  assert.deepEqual(originOf(auto), {
    mode: 'auto',
    tag: 'Automático · fórum',
    summary: 'Automático · até 8 do fórum',
  });
  const other = blocks(content()).find((b) => b && b.type === 'regions')!;
  assert.equal(originOf(other), null);
});

test('quantityNote: the home shows them all, scrolling past 5', () => {
  assert.equal(
    quantityNote(10),
    'A home mostra os 10; a lista rola dentro da seção a partir de 6.'
  );
  assert.equal(quantityNote(5), 'A home mostra os 5.');
  assert.equal(quantityNote(1), 'A home mostra o 1.');
});

// ── hiding topics ───────────────────────────────────────────────────

test('toggleExclude: adds, removes, never repeats, stops at 50', () => {
  assert.deepEqual(toggleExclude([], 5), [5]);
  assert.deepEqual(toggleExclude([5, 6], 5), [6]);
  assert.deepEqual(toggleExclude([5], 6), [5, 6]);
  const full = Array.from({ length: 50 }, (_, i) => i + 1);
  assert.deepEqual(toggleExclude(full, 99), full);
  assert.equal(toggleExclude(full, 99) === full, false);
  assert.deepEqual(toggleExclude(full, 50), full.slice(0, 49));
});

const entry = (id: number, extra: Partial<IForumTopicEntry> = {}) =>
  ({
    topicId: id,
    path: `/t${id}-x`,
    rawTitle: `Tópico ${id}`,
    author: 'Ana',
    category: 'Luvret',
    excerpt: '',
    lastPostAt: '2026-12-04T12:00:00.000Z',
    ...extra,
  }) satisfies IForumTopicEntry;

const snapshot = (n: number) => ({
  feed: 'recentes' as const,
  fetchedAt: '2026-12-04T12:00:00.000Z',
  entries: Array.from({ length: n }, (_, i) => entry(100 + i)),
});

function withAuto(limit: number, exclude: number[]) {
  const c = content();
  const at = c.rows.findIndex((r) =>
    r.blocks.some((b) => b?.type === 'quests')
  );
  const side = c.rows[at].blocks.findIndex((b) => b?.type === 'quests');
  const block = c.rows[at].blocks[side] as IPortalQuestsBlock;
  c.rows[at].blocks[side] = {
    ...block,
    source: { ...autoSourceFor(block), limit, exclude },
  };
  return { c, id: block.id };
}

test('includedTopicIds: the real rules; hidden ones leave and the next one rises', () => {
  const snap = snapshot(8);
  const a = withAuto(5, []);
  assert.deepEqual(
    [...includedTopicIds(a.c, a.id, snap)],
    [100, 101, 102, 103, 104]
  );
  const b = withAuto(5, [101]);
  assert.deepEqual(
    [...includedTopicIds(b.c, b.id, snap)],
    [100, 102, 103, 104, 105]
  );
  // Everything hidden: nothing is taken (the reserve shows).
  const all = withAuto(
    5,
    snap.entries.map((e) => e.topicId)
  );
  assert.equal(includedTopicIds(all.c, all.id, snap).size, 0);
  // A manual block takes nothing.
  assert.equal(includedTopicIds(content(), quests().id, snap).size, 0);
});

test('feedView: dividers, hidden rows and what falls outside the quantity', () => {
  const snap = snapshot(8);
  const { c, id } = withAuto(5, [101]);
  const included = includedTopicIds(c, id, snap);
  const view = feedView(snap.entries, [101], included, 3);
  assert.equal(view.shown, 5);
  assert.equal(view.hiddenCount, 1);
  assert.deepEqual(
    view.rows.map((r) => [r.entry.topicId, r.hidden]),
    [
      [100, false],
      [101, true],
      [102, false],
      [103, false],
      [104, false],
      [105, false],
    ]
  );
  assert.deepEqual(
    view.rest.map((e) => e.topicId),
    [106, 107]
  );
  // The 4th shown topic (103 -> row 3) starts "só em Ver todas".
  assert.equal(view.cutAt, 4);
  assert.equal(view.rows[view.cutAt!].entry.topicId, 104);
  // A quantity the home covers has no divider.
  const small = withAuto(3, []);
  assert.equal(
    feedView(snap.entries, [], includedTopicIds(small.c, small.id, snap), 3)
      .cutAt,
    null
  );
});

// ── time ────────────────────────────────────────────────────────────

test('ageLabel and topicWhen: relative, then a date after a month', () => {
  const now = Date.parse('2026-12-04T12:00:00.000Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  assert.equal(ageLabel(ago(10_000), now), 'agora há pouco');
  assert.equal(ageLabel(ago(4 * 60_000), now), 'há 4 min');
  assert.equal(ageLabel(ago(2 * 3_600_000), now), 'há 2 h');
  assert.equal(ageLabel(ago(26 * 3_600_000), now), 'ontem');
  assert.equal(ageLabel(ago(3 * 86_400_000), now), 'há 3 dias');
  assert.equal(topicWhen(ago(3 * 86_400_000), now), 'há 3 dias');
  assert.equal(topicWhen('2026-09-01T12:00:00.000Z', now), '01/09/2026');
  assert.equal(ageLabel('nope', now), '');
});

test('spotlight: originOf summarises the parts; includedTopicIds reads posts', () => {
  const mesa = makeBlank('spotlight', 'mesa');
  if (mesa.type !== 'spotlight') throw new Error('type');
  assert.equal(originOf(mesa)?.summary, 'Trama · fórum (8)');
  mesa.ads.show = true;
  mesa.items.push({ id: 'slide-a', image: '', alt: '', href: null });
  assert.match(originOf(mesa)!.summary, /1 anúncio$/);
  const c = content();
  c.rows.push({ id: 'linha-mesa', kind: 'single', blocks: [mesa] });
  mesa.recent.exclude = [100];
  const ids = includedTopicIds(c, 'mesa', snapshot(10));
  assert.equal(ids.size, 8);
  assert.ok(!ids.has(100) && ids.has(101));
});

test('spotlight: the pair row shows its own count, in the tree and the home', () => {
  const mesa = makeBlank('spotlight', 'mesa');
  if (mesa.type !== 'spotlight') throw new Error('type');
  assert.equal(spotlightHomeLimit(mesa.recent, false), 8);
  assert.equal(spotlightHomeLimit(mesa.recent, true), 3);
  assert.equal(spotlightHomeLimit({ limit: 8, pairLimit: 5 }, true), 5);
  assert.equal(originOf(mesa, true)?.summary, 'Trama · fórum (3)');
  assert.equal(originOf(mesa, false)?.summary, 'Trama · fórum (8)');
  mesa.recent.pairLimit = 5;
  assert.equal(originOf(mesa, true)?.summary, 'Trama · fórum (5)');
  mesa.recent.show = false;
  assert.equal(originOf(mesa, true)?.summary, 'Trama');
});

test('spotlight: the tagline hint does not repeat "opcional" from the label', () => {
  const schema = PORTAL_BLOCK_SCHEMAS.spotlight as unknown as {
    properties: Record<string, unknown>;
  };
  const text = JSON.stringify(schema);
  assert.equal(/Opcional\. Aparece/.test(text), false);
  assert.ok(text.includes('Aparece em destaque depois do texto.'));
});

test('online: the tree summary follows the switches and the limit', () => {
  const online = makeBlank('online', 'online');
  if (online.type !== 'online') throw new Error('type');
  const origin = originOf(online);
  assert.equal(origin?.summary, 'Online · até 20 nomes');
  assert.equal(origin?.mode, 'auto');
  online.limit = 1;
  assert.equal(originOf(online)?.summary, 'Online · até 1 nome');
  online.show.now = false;
  assert.equal(originOf(online)?.summary, 'Online · só as contagens');
});

test('online: the form validates blank() and mirrors the strict validator', () => {
  const content = JSON.parse(JSON.stringify(PORTAL_CONTENT));
  const online = makeBlank('online', 'online');
  if (online.type !== 'online') throw new Error('type');
  content.rows.push({ id: 'linha-online', kind: 'single', blocks: [online] });
  assert.equal(validatePortalContent(content).ok, true);
  const limit = PORTAL_BLOCK_SCHEMAS.online.properties!.limit;
  for (const bad of [0, 51]) {
    online.limit = bad;
    assert.equal(validatePortalContent(content).ok, false, `limit ${bad}`);
    assert.ok(bad < limit.minimum! || bad > limit.maximum!);
  }
  for (const good of [1, 50]) {
    online.limit = good;
    assert.equal(validatePortalContent(content).ok, true, `limit ${good}`);
  }
  // A heading title past the schema's max is refused by both.
  const title =
    PORTAL_BLOCK_SCHEMAS.online.properties!.heading.properties!.title;
  online.limit = 20;
  online.heading.title = 'x'.repeat(title.maxLength! + 1);
  assert.equal(validatePortalContent(content).ok, false);
});

test('online: readOnlineBody accepts the server body only', () => {
  const good = {
    feed: 'online',
    ok: true,
    fetchedAt: ONLINE_SNAPSHOT.fetchedAt,
    snapshot: ONLINE_SNAPSHOT,
  };
  assert.equal(readOnlineBody(good)?.total, 14);
  assert.equal(readOnlineBody({ ...good, ok: false, snapshot: null }), null);
  assert.equal(readOnlineBody({ ...good, fetchedAt: null }), null);
  assert.equal(readOnlineBody({ ...good, snapshot: { total: 1 } }), null);
  assert.equal(
    readOnlineBody({ ...good, snapshot: { ...ONLINE_SNAPSHOT, now: 'x' } }),
    null
  );
  assert.equal(readOnlineBody(null), null);
  assert.equal(readOnlineBody('x'), null);
});

test('readTopicsBody keeps the topics feeds as they were', () => {
  const read = readTopicsBody('recentes');
  assert.equal(read({ ok: false, fetchedAt: null, entries: [] }), null);
  assert.equal(read({ ok: true, fetchedAt: 'x', entries: 'no' }), null);
  assert.deepEqual(read({ ok: true, fetchedAt: 'x', entries: [] }), {
    feed: 'recentes',
    entries: [],
    fetchedAt: 'x',
  });
});

test('online: the box says the counts, the record and the totals', () => {
  const lines = onlineLines(ONLINE_SNAPSHOT);
  assert.equal(
    lines.now,
    'Leitura das 14:32 · 14 online (9 registrados, 1 invisível e 4 visitantes)'
  );
  assert.equal(
    lines.more,
    '1 membro nas últimas 24 horas · recorde de 87 em Sáb 12 Out 2024 - 21:14 · 1.284 membros · 96.310 mensagens'
  );
  const bare = onlineLines({
    ...ONLINE_SNAPSHOT,
    record: null,
    members: null,
    posts: null,
  });
  assert.equal(bare.more, '1 membro nas últimas 24 horas');
});

test('online: the refresh notice tells failure, cooldown and news', () => {
  assert.equal(refreshNotice(true, 'a', 'a', 'ok'), 'O fórum não respondeu.');
  assert.match(refreshNotice(false, 'a', 'a', 'ok'), /há pouco/);
  assert.equal(refreshNotice(false, 'a', 'b', 'ok'), 'ok');
  assert.equal(refreshNotice(false, null, 'b', 'ok'), 'ok');
});

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  process.exit(1);
}
console.log('portalFeedPanel: all ok');
