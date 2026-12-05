/**
 * Migração v1 -> v2 do conteúdo do portal (pura). Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import type { IPortalContentV1 as IPortalContent } from '../db/portal/portalV1';
import type { IPortalContent as IPortalContentV2 } from '../db/portal/portal';
import { upgradePortalContent } from '../lib/portalMigrate';
import { PORTAL_CONTENT_V1 } from './fixtures/portalContentV1';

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

const v1 = (): IPortalContent => structuredClone(PORTAL_CONTENT_V1);
const up = (x: unknown) => upgradePortalContent(x) as IPortalContentV2;
const urls = (x: unknown) =>
  new Set(
    JSON.stringify(x).match(/(?:\/api\/images\/|\/portal\/)[^"\\\s]+/g) ?? []
  );

test('6 linhas na ordem legada, com ids determinísticos', () => {
  const out = up(v1());
  assert.equal(out.schemaVersion, 2);
  assert.deepEqual(
    out.rows.map((r) => [
      r.id,
      r.kind,
      r.blocks.map((b) => `${b?.id}:${b?.type}`),
    ]),
    [
      ['linha-1', 'single', ['guia:steps']],
      ['linha-2', 'single', ['mundo:regions']],
      ['linha-3', 'pair', ['aventuras:quests', 'avisos:news']],
      ['linha-4', 'pair', ['personagens:characters', 'eventos:events']],
      ['linha-5', 'single', ['forum:topics']],
      ['linha-6', 'single', ['mapa:map']],
    ]
  );
});

test('textos e itens preservados campo a campo', () => {
  const src = v1();
  const out = up(src);
  const b = out.rows.flatMap((r) => r.blocks);
  const by = (t: string) =>
    b.find((x) => x?.type === t) as never as Record<string, unknown>;
  assert.equal(by('steps').title, src.journeyTitle);
  assert.equal(by('steps').label, src.labels.steps);
  assert.equal(by('regions').title, src.worldTitle);
  assert.equal(by('regions').label, src.labels.regions);
  assert.deepEqual(by('quests').heading, src.headings.quests);
  assert.deepEqual(by('news').heading, src.headings.news);
  assert.deepEqual(by('events').heading, src.headings.agenda);
  assert.deepEqual(by('topics').heading, src.headings.topics);
  assert.deepEqual(by('characters').heading, src.headings.roster);
  assert.equal(by('characters').label, src.labels.characters);
  assert.deepEqual(by('steps').items, src.steps);
  assert.deepEqual(by('regions').items, src.regions);
  assert.deepEqual(by('quests').items, src.quests);
  assert.deepEqual(by('news').items, src.news);
  assert.deepEqual(by('events').items, src.events);
  assert.deepEqual(by('characters').items, src.characters);
  assert.deepEqual(by('topics').items, src.topics);
  assert.deepEqual(by('quests').source, { mode: 'manual' });
  const { id, type, ...map } = by('map');
  assert.deepEqual([id, type], ['mapa', 'map']);
  assert.deepEqual(map, src.map);
  for (const k of [
    'logo',
    'eyebrow',
    'hero',
    'nav',
    'sections',
    'footer',
    'socials',
  ] as const) {
    assert.deepEqual(out[k], src[k], k);
  }
});

test('ids de item preservados', () => {
  const src = v1();
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const out = up(src);
  const items = (t: string) =>
    ids(
      (
        out.rows
          .flatMap((r) => r.blocks)
          .find((x) => x?.type === t) as never as {
          items: { id: string }[];
        }
      ).items
    );
  assert.deepEqual(items('steps'), ids(src.steps));
  assert.deepEqual(items('topics'), ids(src.topics));
  assert.deepEqual(items('characters'), ids(src.characters));
});

test('campos legados removidos (layout, feeds, listas, map)', () => {
  const src = {
    ...v1(),
    feeds: { characters: { mode: 'manual' }, topics: { mode: 'manual' } },
  };
  const out = up(src) as unknown as Record<string, unknown>;
  for (const k of [
    'layout',
    'feeds',
    'steps',
    'regions',
    'quests',
    'news',
    'events',
    'characters',
    'topics',
    'map',
    'headings',
    'labels',
    'journeyTitle',
    'worldTitle',
  ]) {
    assert.equal(k in out, false, k);
  }
});

test('layout alterado é ignorado', () => {
  const a = v1();
  const b = v1();
  b.layout = [{ id: 'x', type: 'map', enabled: false }];
  assert.deepEqual(up(a), up(b));
});

test('idempotente', () => {
  const once = up(v1());
  assert.deepEqual(up(once), once);
  assert.equal(up(once), once);
});

test('lixo, null, undefined, array e v2 passam intactos', () => {
  for (const x of [
    null,
    undefined,
    3,
    'a',
    [],
    [1],
    {},
    { schemaVersion: 3 },
  ]) {
    assert.equal(upgradePortalContent(x), x);
  }
  const v2 = up(v1());
  assert.equal(upgradePortalContent(v2), v2);
});

test('v2 com spotlight válido passa intacto', () => {
  const v2 = up(v1()) as unknown as Record<string, unknown>;
  const spotlight = {
    id: 'mesa',
    type: 'spotlight',
    plot: {
      show: true,
      label: 'Trama em curso',
      title: 'Crepúsculo',
      text: 'Primeiro parágrafo.',
    },
    recent: {
      show: true,
      label: 'Últimas mensagens',
      feed: 'recentes',
      limit: 8,
      exclude: [],
    },
    ads: { show: true, label: 'Anúncios', autoplay: true },
    items: [
      { id: 'slide-a', image: '/portal/rift.webp', alt: 'Evento', href: null },
    ],
  };
  const withSpot = {
    ...v2,
    rows: [
      ...(v2.rows as unknown[]),
      { id: 'linha-mesa', kind: 'single', blocks: [spotlight] },
    ],
  };
  assert.deepEqual(upgradePortalContent(withSpot), withSpot);
});

test('v1 parcial não lança', () => {
  for (const x of [
    { schemaVersion: 1 },
    { schemaVersion: 1, labels: null, headings: 'x', map: [], steps: 'x' },
    { schemaVersion: 1, quests: null, hero: null },
  ]) {
    const out = up(x);
    assert.equal(out.schemaVersion, 2);
    assert.equal(out.rows.length, 6);
    assert.deepEqual(up(out), out);
  }
});

test('mesmo conjunto de imagens antes e depois', () => {
  const src = v1();
  const before = urls(src);
  assert.ok(before.size > 10);
  assert.deepEqual(urls(up(src)), before);
});

if (failed > 0) {
  console.error(`\n${failed} falha(s)`);
  process.exit(1);
}
