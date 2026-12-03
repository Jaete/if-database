/**
 * Validador do conteúdo do portal (puro, sem banco). Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import type { IPortalContent } from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { PORTAL_ART_FILES, PORTAL_HOME_COUNTS } from '../lib/portalLimits';
import {
  isPortalImage,
  normalizePortalHref,
  sanitizePortalContent,
  validatePortalContent,
} from '../lib/portalValidate';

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

const clone = (): IPortalContent => structuredClone(PORTAL_CONTENT);
const errorsOf = (raw: unknown) => {
  const result = validatePortalContent(raw);
  return result.ok ? [] : result.errors;
};
const hasError = (raw: unknown, path: string) =>
  errorsOf(raw).some((e) => e.path === path);

test('PORTAL_CONTENT passa no estrito sem erro', () => {
  const result = validatePortalContent(PORTAL_CONTENT);
  assert.deepEqual(result.ok ? [] : result.errors, []);
  assert.ok(result.ok);
  assert.deepEqual(result.content, PORTAL_CONTENT);
});

test('a lista de artes confere com public/portal', () => {
  if (!existsSync('public/portal')) return;
  const files = readdirSync('public/portal')
    .filter((f) => f.endsWith('.webp'))
    .map((f) => `/portal/${f}`)
    .sort();
  assert.deepEqual([...PORTAL_ART_FILES].sort(), files);
});

test('hrefs recusados', () => {
  for (const bad of [
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    '  javascript:alert(1)',
    'data:text/html,x',
    'http://x.com',
    '//evil.com',
    '/\\evil.com',
    '#naoexiste',
    '/a b',
    '/a\nb',
    `/${'a'.repeat(300)}`,
    'https://user:pw@x.com',
    'https://',
    '',
    null,
    42,
  ]) {
    assert.equal(normalizePortalHref(bad), null, String(bad));
  }
});

test('hrefs aceitos', () => {
  for (const ok of ['#aventuras', '/t1-topico', 'https://discord.gg/x']) {
    assert.equal(normalizePortalHref(ok), ok);
  }
  assert.equal(normalizePortalHref('#sistema'), null);
  assert.equal(normalizePortalHref('#sistema', { anyHash: true }), '#sistema');
});

test('imagens', () => {
  for (const ok of ['/portal/hero.webp', `/api/images/${'a'.repeat(24)}`]) {
    assert.equal(isPortalImage(ok), true, ok);
  }
  for (const bad of [
    '/portal/../x.webp',
    '/portal/x.png',
    '/portal/inexistente.webp',
    'https://x.com/a.webp',
    'url(x)',
    '/api/images/xyz',
    '',
    null,
  ]) {
    assert.equal(isPortalImage(bad), false, String(bad));
  }
});

test('tabela maliciosa no conteúdo é recusada com o caminho', () => {
  const c = clone();
  c.steps[0].action.href = 'javascript:alert(1)';
  c.quests[1].image = 'https://evil.com/x.webp';
  c.socials[0].href = 'http://x.com';
  c.map.image = 'url(x)';
  c.nav[0].href = '#naoexiste';
  assert.ok(hasError(c, 'steps[0].action.href'));
  assert.ok(hasError(c, 'quests[1].image'));
  assert.ok(hasError(c, 'socials[0].href'));
  assert.ok(hasError(c, 'map.image'));
  assert.ok(hasError(c, 'nav[0].href'));
});

test('limites de texto e de lista com caminho', () => {
  const c = clone();
  c.steps[0].title = 'x'.repeat(81);
  c.quests[0].preview = 'x'.repeat(241);
  c.news[0].copy = 'x'.repeat(1201);
  c.hero.lines = ['a', 'b', 'c'];
  c.map.items = Array(9).fill('item');
  c.quests = Array.from({ length: 21 }, (_, i) => ({
    ...PORTAL_CONTENT.quests[0],
    id: `quest-${i}`,
  }));
  assert.ok(hasError(c, 'steps[0].title'));
  assert.ok(hasError(c, 'quests[0]') === false);
  assert.ok(hasError(c, 'quests'));
  assert.ok(hasError(c, 'news[0].copy'));
  assert.ok(hasError(c, 'hero.lines'));
  assert.ok(hasError(c, 'map.items'));
});

test('lista com mínimo exigido', () => {
  const c = clone();
  c.steps = [];
  assert.ok(hasError(c, 'steps'));
});

test('texto vazio, aparado e com controle', () => {
  const c = clone();
  c.eyebrow = '   ';
  c.worldTitle = 'Mundo\u0000';
  assert.ok(hasError(c, 'eyebrow'));
  assert.ok(hasError(c, 'worldTitle'));
  const d = clone();
  d.eyebrow = '  Olá  ';
  const ok = validatePortalContent(d);
  assert.ok(ok.ok && ok.content.eyebrow === 'Olá');
});

test('chave desconhecida e tipo errado', () => {
  const c = { ...clone(), extra: 1 };
  assert.ok(hasError(c, 'extra'));
  const d = clone() as unknown as Record<string, unknown>;
  d.steps = 'x';
  assert.ok(hasError(d, 'steps'));
  assert.ok(errorsOf(null).length > 0);
  assert.ok(errorsOf([]).length > 0);
});

test('ids: gera o que falta e rejeita repetidos', () => {
  const c = clone() as unknown as { regions: Record<string, unknown>[] };
  delete c.regions[0].id;
  const ok = validatePortalContent(c);
  assert.ok(ok.ok);
  assert.match(ok.content.regions[0].id, /^region-[a-z0-9]+$/);
  const d = clone();
  d.regions[1].id = d.regions[0].id;
  assert.ok(hasError(d, 'regions[1].id'));
  const e = clone();
  e.regions[0].id = 'Id Inválido';
  assert.ok(hasError(e, 'regions[0].id'));
});

test('nav.section órfão e chaves de sections', () => {
  const c = clone();
  c.nav[2].section = 'nao-existe';
  assert.ok(hasError(c, 'nav[2].section'));
  const d = clone();
  d.sections['Chave Ruim'] = d.sections.sistema;
  assert.ok(hasError(d, 'sections.Chave Ruim'));
  const withCtor = clone();
  withCtor.nav[2].section = 'constructor';
  assert.ok(hasError(withCtor, 'nav[2].section'));
});

test('tone fora do enum, focusY e layout', () => {
  const c = clone();
  (c.regions[0] as { tone: string }).tone = 'pink';
  assert.ok(hasError(c, 'regions[0].tone'));
  const d = clone();
  d.steps[0].focusY = 101;
  assert.ok(hasError(d, 'steps[0].focusY'));
  d.steps[0].focusY = 12.5;
  assert.ok(hasError(d, 'steps[0].focusY'));
  const e = clone();
  (e.layout[0] as { type: string }).type = 'carrossel';
  assert.ok(hasError(e, 'layout[0].type'));
  const f = clone();
  f.layout[1].id = f.layout[0].id;
  assert.ok(hasError(f, 'layout[1].id'));
  const g = clone() as unknown as Record<string, unknown>;
  delete g.layout;
  assert.ok(hasError(g, 'layout'));
});

test('campos reservados opcionais passam; schemaVersion errado não', () => {
  const c = clone();
  c.topics[0].forumTopicId = 123;
  c.topics[0].href = '/t123-x';
  c.characters[0].playerSlug = 'kael';
  c.feeds = { characters: { mode: 'manual' }, topics: { mode: 'manual' } };
  assert.ok(validatePortalContent(c).ok);
  const d = clone() as unknown as { schemaVersion: number };
  d.schemaVersion = 2;
  assert.ok(hasError(d, 'schemaVersion'));
});

test('sanitize: href inválido vira pendente, imagem vira arte', () => {
  const c = clone();
  c.steps[0].action.href = 'javascript:alert(1)';
  c.socials[0].href = 'http://x.com';
  c.quests[0].image = 'https://evil.com/x.webp';
  c.logo = 'url(x)';
  const out = sanitizePortalContent(c);
  assert.equal(out.steps[0].action.href, '');
  assert.equal(out.socials[0].href, null);
  assert.equal(out.quests[0].image, '/portal/rift.webp');
  assert.equal(out.logo, '/portal/isekai-logo.webp');
  assert.equal(out.steps[1].title, PORTAL_CONTENT.steps[1].title);
});

test('sanitize: estrutura quebrada devolve o conteúdo embutido', () => {
  assert.equal(sanitizePortalContent(null), PORTAL_CONTENT);
  assert.equal(sanitizePortalContent({ nope: 1 }), PORTAL_CONTENT);
  const c = clone() as unknown as Record<string, unknown>;
  c.steps = 'x';
  assert.equal(sanitizePortalContent(c), PORTAL_CONTENT);
});

test('a home corta pelas contagens e o índice mantém tudo', () => {
  assert.deepEqual(PORTAL_HOME_COUNTS, {
    steps: 3,
    regions: 4,
    quests: 3,
    news: 3,
    characters: 3,
    events: 3,
    topics: 5,
  });
  const c = clone();
  c.quests = Array.from({ length: 8 }, (_, i) => ({
    ...c.quests[0],
    id: `quest-${i}`,
  }));
  assert.equal(c.quests.slice(0, PORTAL_HOME_COUNTS.quests).length, 3);
  assert.equal(c.quests.length, 8);
});

if (failed > 0) {
  console.error(`\n${failed} falha(s)`);
  process.exit(1);
}
