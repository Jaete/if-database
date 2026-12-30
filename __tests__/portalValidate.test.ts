/**
 * Validador do conteúdo do portal (puro, sem banco). Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import type {
  IPortalBlock,
  IPortalContent,
  IPortalListBlock,
  IPortalMapBlock,
  IPortalOnlineBlock,
  IPortalSpotlightBlock,
} from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import {
  PORTAL_ART_FILES,
  PORTAL_HOME_COUNTS,
  PORTAL_JSON_MAX,
} from '../lib/portalLimits';
import { upgradePortalContent } from '../lib/portalMigrate';
import { PORTAL_BLOCK_DEFS } from '../components/PortalEditor/sections';
import { PORTAL_CONTENT_V1 } from './fixtures/portalContentV1';
import {
  NULL_BLOCK_MESSAGE,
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

const blocks = (c: IPortalContent) => c.rows.flatMap((row) => row.blocks);
const block = (c: IPortalContent, id: string): IPortalBlock => {
  const found = blocks(c).find((b) => b?.id === id);
  assert.ok(found, id);
  return found;
};
const list = (c: IPortalContent, id: string) =>
  block(c, id) as IPortalListBlock;
const mapBlock = (c: IPortalContent) => block(c, 'mapa') as IPortalMapBlock;
const messageAt = (raw: unknown, path: string) =>
  errorsOf(raw).find((e) => e.path === path)?.message;

// The default footer kept only Discord; a stored v1 keeps its own channels.
const V1_UPGRADED = {
  ...PORTAL_CONTENT,
  socials: PORTAL_CONTENT_V1.socials,
};

test('PORTAL_CONTENT v2 passa no estrito sem erro e equivale ao upgrade do v1', () => {
  const result = validatePortalContent(PORTAL_CONTENT);
  assert.deepEqual(result.ok ? [] : result.errors, []);
  assert.ok(result.ok);
  assert.deepEqual(result.content, PORTAL_CONTENT);
  assert.deepEqual(upgradePortalContent(PORTAL_CONTENT_V1), V1_UPGRADED);
});

test('estrito recusa v1 em schemaVersion com a mensagem de recarregar', () => {
  assert.equal(
    messageAt(PORTAL_CONTENT_V1, 'schemaVersion'),
    'O painel foi atualizado: recarregue a página'
  );
});

test('body v1 reporta só o erro de schemaVersion', () => {
  const result = validatePortalContent(PORTAL_CONTENT_V1);
  assert.ok(!result.ok);
  assert.deepEqual(result.errors, [
    {
      path: 'schemaVersion',
      message: 'O painel foi atualizado: recarregue a página',
    },
  ]);
});

test('milhares de linhas inválidas geram no máximo 200 erros', () => {
  const huge = {
    ...structuredClone(PORTAL_CONTENT),
    rows: Array.from({ length: 20000 }, () => ({})),
  };
  const result = validatePortalContent(huge);
  assert.ok(!result.ok);
  assert.ok(result.errors.length > 0 && result.errors.length <= 200);
});

test('todos os tipos de bloco existem na home padrão', () => {
  assert.deepEqual(
    blocks(PORTAL_CONTENT).map((b) => b?.type),
    [
      'steps',
      'regions',
      'quests',
      'news',
      'characters',
      'events',
      'topics',
      'map',
    ]
  );
});

test('null em rows[i].blocks[j] é recusado com a mensagem do painel', () => {
  const c = clone();
  c.rows[2].blocks[1] = null;
  assert.equal(messageAt(c, 'rows[2].blocks[1]'), NULL_BLOCK_MESSAGE);
});

test('linha única/dupla precisa do número certo de blocos; sem linhas é erro', () => {
  const c = clone();
  c.rows[2].kind = 'single';
  assert.ok(hasError(c, 'rows[2].blocks'));
  const d = clone();
  d.rows = [];
  assert.ok(hasError(d, 'rows'));
  // One row is enough (links to the removed blocks are repointed first).
  const e = JSON.parse(
    JSON.stringify(clone()).replace(
      /"#(guia|mundo|aventuras|avisos|personagens|eventos|forum|mapa)"/g,
      '"#inicio"'
    )
  ) as IPortalContent;
  e.rows = [e.rows[0]];
  assert.ok(validatePortalContent(e).ok);
});

test('tipo e source de bloco', () => {
  const c = clone();
  (c.rows[0].blocks[0] as { type: string }).type = 'carrossel';
  assert.ok(hasError(c, 'rows[0].blocks[0].type'));
  const d = clone();
  (d.rows[0].blocks[0] as { source: { mode: string } }).source.mode = 'feed';
  assert.ok(hasError(d, 'rows[0].blocks[0].source.mode'));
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
  for (const ok of ['#inicio', '/t1-topico', 'https://discord.gg/x']) {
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
  (list(c, 'guia').items[0] as { action: { href: string } }).action.href =
    'javascript:alert(1)';
  (list(c, 'aventuras').items[1] as { image: string }).image =
    'https://evil.com/x.webp';
  c.socials[0].href = 'http://x.com';
  mapBlock(c).image = 'url(x)';
  c.nav[0].href = '#naoexiste';
  assert.ok(hasError(c, 'rows[0].blocks[0].items[0].action.href'));
  assert.ok(hasError(c, 'rows[2].blocks[0].items[1].image'));
  assert.ok(hasError(c, 'socials[0].href'));
  assert.ok(hasError(c, 'rows[5].blocks[0].image'));
  assert.ok(hasError(c, 'nav[0].href'));
});

test('limites de texto e de lista com caminho', () => {
  const c = clone();
  list(c, 'guia').items[0].title = 'x'.repeat(81);
  (list(c, 'aventuras').items[0] as { preview: string }).preview = 'x'.repeat(
    241
  );
  list(c, 'avisos').items[0].copy = 'x'.repeat(1201);
  c.hero.lines = ['a', 'b', 'c'];
  mapBlock(c).items = Array(9).fill('item');
  const quests = list(c, 'aventuras');
  quests.items = Array.from({ length: 21 }, (_, i) => ({
    ...quests.items[0],
    id: `quest-${i}`,
  })) as typeof quests.items;
  assert.ok(hasError(c, 'rows[0].blocks[0].items[0].title'));
  assert.ok(hasError(c, 'rows[2].blocks[0].items'));
  assert.equal(messageAt(c, 'rows[2].blocks[0].items'), 'Passa de 20 itens.');
  assert.ok(hasError(c, 'rows[2].blocks[1].items[0].copy'));
  assert.ok(hasError(c, 'hero.lines'));
  assert.ok(hasError(c, 'rows[5].blocks[0].items'));
});

test('20 itens passam; lista vazia e mapa vazio não', () => {
  const c = clone();
  const quests = list(c, 'aventuras');
  quests.items = Array.from({ length: 20 }, (_, i) => ({
    ...quests.items[0],
    id: `quest-${i}`,
  })) as typeof quests.items;
  assert.ok(validatePortalContent(c).ok);
  const d = clone();
  list(d, 'guia').items = [];
  assert.ok(hasError(d, 'rows[0].blocks[0].items'));
  const e = clone();
  mapBlock(e).items = [];
  assert.ok(hasError(e, 'rows[5].blocks[0].items'));
});

test('texto vazio, aparado e com controle', () => {
  const c = clone();
  c.eyebrow = '   ';
  (list(c, 'mundo') as { title: string }).title = 'Mundo\u0000';
  assert.ok(hasError(c, 'eyebrow'));
  assert.ok(hasError(c, 'rows[1].blocks[0].title'));
  const d = clone();
  d.eyebrow = '  Olá  ';
  const ok = validatePortalContent(d);
  assert.ok(ok.ok && ok.content.eyebrow === 'Olá');
});

test('chave desconhecida e tipo errado', () => {
  const c = { ...clone(), extra: 1 };
  assert.ok(hasError(c, 'extra'));
  const d = clone() as unknown as Record<string, unknown>;
  d.rows = 'x';
  assert.ok(hasError(d, 'rows'));
  const old = { ...clone(), layout: [] };
  assert.ok(hasError(old, 'layout'));
  assert.ok(errorsOf(null).length > 0);
  assert.ok(errorsOf([]).length > 0);
});

test('ids de item: gera o que falta, rejeita repetidos no conteúdo todo', () => {
  const c = clone();
  delete (list(c, 'mundo').items[0] as { id?: string }).id;
  const ok = validatePortalContent(c);
  assert.ok(ok.ok);
  const generated = (block(ok.content, 'mundo') as IPortalListBlock).items[0]
    .id;
  assert.match(generated, /^region-[a-z0-9]+$/);
  const d = clone();
  list(d, 'mundo').items[1].id = list(d, 'mundo').items[0].id;
  assert.ok(hasError(d, 'rows[1].blocks[0].items[1].id'));
  // Repeated across different blocks.
  const cross = clone();
  list(cross, 'avisos').items[0].id = list(cross, 'aventuras').items[0].id;
  assert.ok(hasError(cross, 'rows[2].blocks[1].items[0].id'));
  const e = clone();
  list(e, 'mundo').items[0].id = 'Id Inválido';
  assert.ok(hasError(e, 'rows[1].blocks[0].items[0].id'));
});

test('ids de bloco e de linha: formato, repetidos, reservados, diálogos', () => {
  const bad = (id: string) => {
    const c = clone();
    c.rows[1].blocks[0]!.id = id;
    return hasError(c, 'rows[1].blocks[0].id');
  };
  for (const id of ['', '1abc', 'Mundo', 'a_b', 'a'.repeat(33), 'x y']) {
    assert.ok(bad(id), id);
  }
  // reserved ids, `-titulo` suffix and menu dialog keys (sections)
  for (const id of ['inicio', 'nav', 'titulo', 'portal-detail-title']) {
    assert.ok(bad(id), id);
  }
  assert.ok(bad('guia-titulo'));
  assert.ok(bad('sistema'), 'colide com a chave de um diálogo');
  assert.ok(bad('guia'), 'repetido');
  assert.equal(bad('mundo-2'), false);
  const dupRow = clone();
  dupRow.rows[1].id = dupRow.rows[0].id;
  assert.ok(hasError(dupRow, 'rows[1].id'));
  const badRow = clone();
  badRow.rows[1].id = 'Linha 2';
  assert.ok(hasError(badRow, 'rows[1].id'));
});

test('âncoras são dinâmicas: id de bloco vale, bloco removido dá erro', () => {
  const c = clone();
  c.nav[0].href = '#inicio';
  mapBlock(c).action.href = '#personagens';
  assert.ok(validatePortalContent(c).ok);
  // Remove the "Personagens" pair: links to it are now broken.
  c.rows[3].blocks = [c.rows[3].blocks[1]];
  c.rows[3].kind = 'single';
  assert.equal(
    messageAt(c, 'rows[5].blocks[0].action.href'),
    'Esse destino não existe mais. Escolha outro.'
  );
  assert.ok(hasError(c, 'nav[5].href'));
  assert.equal(normalizePortalHref('#x1'), null);
  assert.equal(
    normalizePortalHref('#x1', { anchors: new Set(['#x1']) }),
    '#x1'
  );
  assert.equal(normalizePortalHref('#inicio'), '#inicio');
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

test('nav.viewer: chave conhecida, nunca junto de section', () => {
  const c = clone();
  c.nav[0] = { ...c.nav[0], href: '', viewer: 'classes' };
  assert.deepEqual(errorsOf(c), []);
  const noHref: Record<string, unknown> = { ...c.nav[0] };
  delete noHref.href;
  c.nav[0] = noHref as unknown as IPortalContent['nav'][number];
  assert.deepEqual(errorsOf(c), []);
  const unknown = clone();
  (unknown.nav[0] as { viewer?: string }).viewer = 'monstros';
  assert.ok(hasError(unknown, 'nav[0].viewer'));
  const both = clone();
  both.nav[2].viewer = 'spells';
  assert.ok(hasError(both, 'nav[2].viewer'));
});

test('nav.newTab: booleano; some no item com visualizador', () => {
  const c = clone();
  c.nav[0] = { ...c.nav[0], href: '/forum', newTab: true };
  assert.deepEqual(errorsOf(c), []);
  (c.nav[0] as { newTab?: unknown }).newTab = 'sim';
  assert.ok(hasError(c, 'nav[0].newTab'));
  const viewer = clone();
  viewer.nav[0] = { ...viewer.nav[0], href: '', viewer: 'races', newTab: true };
  const result = validatePortalContent(viewer);
  assert.ok(result.ok);
  assert.equal(result.content.nav[0].newTab, undefined);
});

test('tone fora do enum e focusY', () => {
  const c = clone();
  (list(c, 'mundo').items[0] as { tone: string }).tone = 'pink';
  assert.ok(hasError(c, 'rows[1].blocks[0].items[0].tone'));
  const d = clone();
  const step = list(d, 'guia').items[0] as { focusY?: number };
  step.focusY = 101;
  assert.ok(hasError(d, 'rows[0].blocks[0].items[0].focusY'));
  step.focusY = 12.5;
  assert.ok(hasError(d, 'rows[0].blocks[0].items[0].focusY'));
});

test('campos reservados opcionais passam; schemaVersion errado não', () => {
  const c = clone();
  const topics = list(c, 'forum').items[0] as {
    forumTopicId?: number;
    href?: string | null;
  };
  topics.forumTopicId = 123;
  topics.href = '/t123-x';
  (list(c, 'personagens').items[0] as { playerSlug?: string }).playerSlug =
    'kael';
  assert.ok(validatePortalContent(c).ok);
  const d = clone() as unknown as { schemaVersion: number };
  d.schemaVersion = 3;
  assert.ok(hasError(d, 'schemaVersion'));
});

test('200 KB: mensagem com o tamanho atual', () => {
  const c = clone();
  c.hero.label = 'x'.repeat(PORTAL_JSON_MAX);
  const errors = errorsOf(c);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].path, '');
  assert.match(
    errors[0].message,
    /^A home passou de 200 KB \(agora: \d+ KB\)\. Remova blocos ou itens, ou encurte textos\.$/
  );
});

test('sanitize: href inválido vira pendente, imagem vira arte', () => {
  const c = clone();
  (list(c, 'guia').items[0] as { action: { href: string } }).action.href =
    'javascript:alert(1)';
  c.socials[0].href = 'http://x.com';
  (list(c, 'aventuras').items[0] as { image: string }).image =
    'https://evil.com/x.webp';
  c.logo = 'url(x)';
  const out = sanitizePortalContent(c);
  assert.equal(
    (list(out, 'guia').items[0] as { action: { href: string } }).action.href,
    ''
  );
  assert.equal(out.socials[0].href, null);
  assert.equal(
    (list(out, 'aventuras').items[0] as { image: string }).image,
    '/portal/rift.webp'
  );
  assert.equal(out.logo, '/portal/isekai-logo.webp');
  assert.equal(
    list(out, 'guia').items[1].title,
    list(PORTAL_CONTENT, 'guia').items[1].title
  );
});

test('sanitize: link para bloco removido vira pendente (sem derrubar a home)', () => {
  const c = clone();
  c.rows[3].blocks = [c.rows[3].blocks[1]];
  c.rows[3].kind = 'single';
  const out = sanitizePortalContent(c);
  assert.notEqual(out, PORTAL_CONTENT);
  assert.equal(out.nav[5].href, '');
  assert.equal(out.rows.length, 6);
});

test('sanitize: v1 guardado no banco é migrado em leitura', () => {
  const out = sanitizePortalContent(PORTAL_CONTENT_V1);
  assert.deepEqual(out, V1_UPGRADED);
});

test('sanitize: bloco desconhecido é descartado e as linhas compactam', () => {
  const c = clone() as unknown as {
    rows: { kind: string; blocks: unknown[] }[];
  };
  // pair loses one block -> single; row with no known block disappears
  (c.rows[2].blocks[1] as { type: string }).type = 'carrossel';
  c.rows[3].blocks[0] = null;
  c.rows[3].blocks[1] = { type: 'xyz' };
  const out = sanitizePortalContent(c);
  assert.deepEqual(
    out.rows.map((r) => [r.id, r.kind, r.blocks.map((b) => b?.id)]),
    [
      ['linha-1', 'single', ['guia']],
      ['linha-2', 'single', ['mundo']],
      ['linha-3', 'single', ['aventuras']],
      ['linha-5', 'single', ['forum']],
      ['linha-6', 'single', ['mapa']],
    ]
  );
});

test('sanitize: source ausente ou mode inválido rebaixa para manual; estrito recusa', () => {
  const c = clone();
  const target = list(c, 'aventuras');
  (target as unknown as { source: unknown }).source = { mode: 'feed' };
  const noSource = list(c, 'avisos');
  delete (noSource as unknown as { source?: unknown }).source;
  const out = sanitizePortalContent(c);
  assert.deepEqual(list(out, 'aventuras').source, { mode: 'manual' });
  assert.deepEqual(list(out, 'avisos').source, { mode: 'manual' });
  assert.equal(list(out, 'aventuras').items.length, target.items.length);
  assert.ok(errorsOf(c).length > 0);
  // no items to fall back on: still dropped
  (target as unknown as { items: unknown[] }).items = [];
  assert.equal(
    blocks(sanitizePortalContent(c)).some((b) => b?.id === 'aventuras'),
    false
  );
});

interface IHeaded {
  heading: { action: string; indexTitle: string };
}

test('indexTitle só é exigido com botão (action preenchido)', () => {
  const withButton = clone();
  const q = block(withButton, 'aventuras') as unknown as IHeaded;
  q.heading.action = 'Ver todas';
  q.heading.indexTitle = '';
  assert.equal(
    errorsOf(withButton).some((e) => e.path.endsWith('heading.indexTitle')),
    true
  );
  const noButton = clone();
  const n = block(noButton, 'aventuras') as unknown as IHeaded;
  n.heading.action = '';
  n.heading.indexTitle = '';
  assert.equal(errorsOf(noButton).length, 0);
});

test('sanitize: sem linhas ou estrutura quebrada devolve o conteúdo embutido', () => {
  assert.equal(sanitizePortalContent(null), PORTAL_CONTENT);
  assert.equal(sanitizePortalContent({ nope: 1 }), PORTAL_CONTENT);
  const c = clone() as unknown as Record<string, unknown>;
  c.rows = [];
  assert.equal(sanitizePortalContent(c), PORTAL_CONTENT);
  c.rows = [{ id: 'linha-1', kind: 'single', blocks: [null] }];
  assert.equal(sanitizePortalContent(c), PORTAL_CONTENT);
  c.rows = 'x';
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
});

// ── Spotlight ("Mesa da trama") ───────────────────────────────────

const spotlight = (): IPortalSpotlightBlock => ({
  id: 'mesa',
  type: 'spotlight',
  plot: {
    show: true,
    label: 'Trama em curso',
    title: 'Crepúsculo',
    text: 'Primeiro parágrafo.\n\nSegundo parágrafo.',
    tagline: 'A caçada começou.',
    image: '/portal/map.webp',
  },
  recent: {
    show: true,
    label: 'Últimas mensagens',
    feed: 'recentes',
    limit: 8,
    pairLimit: 3,
    exclude: [7],
    shortcuts: ['mine'],
  },
  ads: { show: true, label: 'Anúncios' },
  items: [
    {
      id: 'slide-a',
      image: '/portal/rift.webp',
      alt: 'Evento',
      href: '/t405-x',
    },
    { id: 'slide-b', image: '/portal/book.webp', alt: '', href: null },
  ],
});
const withSpotlight = (mutate?: (b: IPortalSpotlightBlock) => void) => {
  const c = clone();
  const b = spotlight();
  mutate?.(b);
  c.rows = [...c.rows, { id: 'linha-mesa', kind: 'single', blocks: [b] }];
  return c;
};
const BP = `rows[${PORTAL_CONTENT.rows.length}].blocks[0]`;

test('spotlight: bloco completo válido no estrito', () => {
  assert.deepEqual(errorsOf(withSpotlight()), []);
});

test('spotlight: ads.autoplay antigo é aceito e descartado (estrito e tolerante)', () => {
  const legacy = (b: IPortalSpotlightBlock) => {
    (b.ads as unknown as { autoplay: unknown }).autoplay = false;
  };
  assert.deepEqual(errorsOf(withSpotlight(legacy)), []);
  const out = sanitizePortalContent(withSpotlight(legacy));
  const block = blocks(out).find((x) => x?.type === 'spotlight') as
    | IPortalSpotlightBlock
    | undefined;
  assert.ok(block && !('autoplay' in block.ads));
});

test('spotlight: parte desligada aceita texto vazio; ligada vazia falha', () => {
  const off = withSpotlight((b) => {
    b.plot = { ...b.plot, show: false, label: '', title: '', text: '' };
    b.recent.show = false;
    b.recent.label = '';
  });
  assert.deepEqual(errorsOf(off), []);
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.plot.title = '';
      }),
      `${BP}.plot.title`
    )
  );
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.recent.label = '  ';
      }),
      `${BP}.recent.label`
    )
  );
});

test('spotlight: tudo desligado falha; anúncios ligados sem slide falham', () => {
  const none = withSpotlight((b) => {
    b.plot.show = false;
    b.recent.show = false;
    b.ads.show = false;
  });
  assert.ok(hasError(none, BP));
  const noSlides = withSpotlight((b) => {
    b.items = [];
  });
  assert.ok(hasError(noSlides, `${BP}.items`));
  const noSlidesOff = withSpotlight((b) => {
    b.items = [];
    b.ads.show = false;
  });
  assert.deepEqual(errorsOf(noSlidesOff), []);
});

test('spotlight: href perigoso e imagem externa falham; alt vazio passa', () => {
  for (const href of ['javascript:alert(1)', 'http://x.com/a']) {
    assert.ok(
      hasError(
        withSpotlight((b) => {
          b.items[0].href = href;
        }),
        `${BP}.items[0].href`
      ),
      href
    );
  }
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.items[0].image = 'https://i.ibb.co/ycP3K071/poster.png';
      }),
      `${BP}.items[0].image`
    )
  );
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.plot.image = 'https://i.imgur.com/gDC4XP6.jpeg';
      }),
      `${BP}.plot.image`
    )
  );
  assert.equal(spotlight().items[1].alt, '');
  assert.deepEqual(errorsOf(withSpotlight()), []);
});

test('spotlight: limites 1..20 de limit e pairLimit; recent.posts é recusado', () => {
  for (const bad of [0, 21, 1.5]) {
    assert.ok(
      hasError(
        withSpotlight((b) => {
          b.recent.limit = bad;
        }),
        `${BP}.recent.limit`
      ),
      `limit ${bad}`
    );
    assert.ok(
      hasError(
        withSpotlight((b) => {
          b.recent.pairLimit = bad;
        }),
        `${BP}.recent.pairLimit`
      ),
      `pairLimit ${bad}`
    );
  }
  assert.deepEqual(
    errorsOf(
      withSpotlight((b) => {
        b.recent.limit = 20;
        b.recent.pairLimit = 1;
      })
    ),
    []
  );
  assert.deepEqual(
    errorsOf(
      withSpotlight((b) => {
        delete b.recent.pairLimit;
      })
    ),
    []
  );
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.recent.posts = [];
      }),
      `${BP}.recent.posts`
    )
  );
  assert.ok(
    hasError(
      withSpotlight((b) => {
        (b.recent as { feed: string }).feed = 'noticias';
      }),
      `${BP}.recent.feed`
    )
  );
});

test('spotlight: limite de slides e de texto da trama', () => {
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.items = Array.from({ length: 11 }, (_, i) => ({
          id: `slide-${i}`,
          image: '/portal/rift.webp',
          alt: '',
          href: null,
        }));
      }),
      `${BP}.items`
    )
  );
  assert.ok(
    hasError(
      withSpotlight((b) => {
        b.plot.text = 'a'.repeat(2001);
      }),
      `${BP}.plot.text`
    )
  );
});

test('spotlight: leitura tolerante nunca derruba a home', () => {
  const sane = (c: IPortalContent) => sanitizePortalContent(c);
  const find = (c: IPortalContent) =>
    blocks(c).find((b) => b?.type === 'spotlight') as
      | IPortalSpotlightBlock
      | undefined;

  const ok = sane(withSpotlight());
  assert.notEqual(ok, PORTAL_CONTENT);
  assert.equal(find(ok)?.items.length, 2);

  // bad slide image: the slide goes, the home stays
  const badSlide = sane(
    withSpotlight((b) => {
      b.items[0].image = 'https://i.ibb.co/x.png';
    })
  );
  assert.notEqual(badSlide, PORTAL_CONTENT);
  assert.deepEqual(
    find(badSlide)?.items.map((i) => i.id),
    ['slide-b']
  );

  // bad recent: switched off without complaint
  const badRecent = sane(
    withSpotlight((b) => {
      (b.recent as unknown as { limit: unknown }).limit = 'x';
    })
  );
  assert.notEqual(badRecent, PORTAL_CONTENT);
  assert.equal(find(badRecent)?.recent.show, false);

  // no valid slide left: ads off
  const noAds = sane(
    withSpotlight((b) => {
      b.items = [{ id: 'slide-a', image: 'javascript:x', alt: '', href: null }];
    })
  );
  assert.notEqual(noAds, PORTAL_CONTENT);
  assert.equal(find(noAds)?.ads.show, false);
  assert.equal(find(noAds)?.items.length, 0);

  // stored posts are stripped; empty required text turns the part off
  const stripped = sane(
    withSpotlight((b) => {
      b.recent.posts = [];
      b.plot.title = '';
    })
  );
  assert.notEqual(stripped, PORTAL_CONTENT);
  assert.equal(find(stripped)?.recent.posts, undefined);
  assert.equal(find(stripped)?.plot.show, false);

  // everything off: the block is dropped, the home stays
  const gone = sane(
    withSpotlight((b) => {
      b.plot.show = false;
      b.recent.show = false;
      b.ads.show = false;
    })
  );
  assert.notEqual(gone, PORTAL_CONTENT);
  assert.equal(find(gone), undefined);

  // garbage inside the block
  const junk = withSpotlight();
  const target = junk.rows[junk.rows.length - 1].blocks[0] as unknown as Record<
    string,
    unknown
  >;
  target.plot = 5;
  target.ads = null;
  target.items = 'x';
  const junked = sane(junk);
  assert.notEqual(junked, PORTAL_CONTENT);
  assert.equal(find(junked)?.recent.show, true);

  // unknown types are still dropped
  const unknown = withSpotlight();
  (
    unknown.rows[unknown.rows.length - 1].blocks[0] as unknown as {
      type: string;
    }
  ).type = 'nope';
  const dropped = sane(unknown);
  assert.notEqual(dropped, PORTAL_CONTENT);
  assert.equal(
    blocks(dropped).some((b) => (b?.type as string) === 'nope'),
    false
  );

  // the tolerant result is stable (idempotent) and valid in the strict gate
  assert.deepEqual(errorsOf(sane(withSpotlight())), []);
});

test('spotlight tolerante: slide id repetido entre dois blocos não derruba a home', () => {
  const twin = () => {
    const c = clone();
    const first = spotlight();
    const second = { ...spotlight(), id: 'mesa-2' };
    first.items = [
      { id: 'dd', image: '/portal/rift.webp', alt: '', href: null },
      { id: 'slide-b', image: '/portal/book.webp', alt: '', href: null },
    ];
    second.items = [
      { id: 'dd', image: '/portal/map.webp', alt: '', href: null },
      { id: 'slide-c', image: '/portal/book.webp', alt: '', href: null },
    ];
    c.rows = [
      ...c.rows,
      { id: 'linha-mesa', kind: 'single', blocks: [first] },
      { id: 'linha-mesa-2', kind: 'single', blocks: [second] },
    ];
    return c;
  };
  const out = sanitizePortalContent(twin());
  assert.notEqual(out, PORTAL_CONTENT);
  const spots = blocks(out).filter(
    (b): b is IPortalSpotlightBlock => b?.type === 'spotlight'
  );
  assert.equal(spots.length, 2);
  const slideIds = spots.flatMap((s) => s.items.map((i) => i.id));
  assert.equal(slideIds.length, 4);
  assert.equal(new Set(slideIds).size, 4, slideIds.join(','));
  // the first occurrence keeps its id; only the collision is renamed
  assert.equal(spots[0].items[0].id, 'dd');
  assert.notEqual(spots[1].items[0].id, 'dd');
  assert.match(spots[1].items[0].id, /^slide-[a-z0-9]+$/);
  assert.deepEqual(errorsOf(out), []);
});

test('spotlight tolerante: slide id igual ao de item de outro bloco é trocado', () => {
  const c = clone();
  const news = c.rows.flatMap((r) => r.blocks).find((b) => b?.type === 'news');
  const newsItemId = (news as IPortalListBlock).items[0].id;
  const b = spotlight();
  b.items = [
    { id: newsItemId, image: '/portal/rift.webp', alt: '', href: null },
  ];
  c.rows = [...c.rows, { id: 'linha-mesa', kind: 'single', blocks: [b] }];
  const out = sanitizePortalContent(c);
  assert.notEqual(out, PORTAL_CONTENT);
  assert.deepEqual(errorsOf(out), []);
  const slide = (
    blocks(out).find((x) => x?.type === 'spotlight') as IPortalSpotlightBlock
  ).items[0];
  assert.notEqual(slide.id, newsItemId);
});

test('PORTAL_BLOCK_DEFS.spotlight: nome, prefixo e padrão válido com 1 slide', () => {
  const def = PORTAL_BLOCK_DEFS.spotlight;
  assert.equal(def.name, 'Mesa da trama');
  assert.equal(def.idPrefix, 'mesa');
  const blank = def.blank();
  assert.equal(blank.recent.limit, 8);
  assert.equal(blank.recent.pairLimit, 3);
  assert.ok(blank.plot.text.length > 0 && blank.plot.text.length <= 2000);
  const c = clone();
  c.rows = [
    ...c.rows,
    {
      id: 'linha-mesa',
      kind: 'single',
      blocks: [
        {
          id: 'mesa',
          type: 'spotlight',
          ...blank,
          ads: { ...blank.ads, show: true },
          items: [
            { id: 'slide-1', ...def.blankItem!(), image: '/portal/rift.webp' },
          ],
        },
      ],
    },
  ];
  assert.deepEqual(errorsOf(c), []);
});

// ── Online ("Quem está no fórum") ─────────────────────────────────

const online = (): IPortalOnlineBlock => ({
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
});
const withOnline = (mutate?: (b: IPortalOnlineBlock) => void) => {
  const c = clone();
  const b = online();
  mutate?.(b);
  c.rows = [...c.rows, { id: 'linha-online', kind: 'single', blocks: [b] }];
  return c;
};
const OP = `rows[${PORTAL_CONTENT.rows.length}].blocks[0]`;
const asRecord = (b: IPortalOnlineBlock) =>
  b as unknown as Record<string, unknown>;

test('online: bloco do blank() e o completo validam no estrito', () => {
  assert.deepEqual(errorsOf(withOnline()), []);
  const blank = PORTAL_BLOCK_DEFS.online.blank();
  const c = clone();
  c.rows.push({
    id: 'linha-online',
    kind: 'single',
    blocks: [{ id: 'online', type: 'online', ...blank }],
  });
  assert.deepEqual(errorsOf(c), []);
});

test('online: limit inteiro de 1 a 50', () => {
  for (const limit of [1, 20, 50]) {
    assert.deepEqual(
      errorsOf(withOnline((b) => (b.limit = limit))),
      [],
      String(limit)
    );
  }
  for (const limit of [0, 51, -1, 2.5, NaN, '20']) {
    assert.ok(
      hasError(
        withOnline((b) => ((asRecord(b) as { limit: unknown }).limit = limit)),
        `${OP}.limit`
      ),
      String(limit)
    );
  }
  assert.ok(
    hasError(
      withOnline((b) => delete (asRecord(b) as { limit?: unknown }).limit),
      `${OP}.limit`
    )
  );
});

test('online: show exige quatro booleanos, sem chave extra', () => {
  for (const key of ['now', 'last24h', 'record', 'totals'] as const) {
    assert.ok(
      hasError(
        withOnline((b) => ((b.show as Record<string, unknown>)[key] = 'sim')),
        `${OP}.show.${key}`
      ),
      key
    );
    assert.ok(
      hasError(
        withOnline((b) => delete (b.show as Record<string, unknown>)[key]),
        `${OP}.show.${key}`
      ),
      key
    );
  }
  assert.ok(
    errorsOf(
      withOnline((b) => ((b.show as Record<string, unknown>).extra = true))
    ).length > 0
  );
  // every part off is fine: the counts at the top always show
  assert.deepEqual(
    errorsOf(
      withOnline((b) => {
        b.show = { now: false, last24h: false, record: false, totals: false };
      })
    ),
    []
  );
});

test('online: título obrigatório; snapshot e chaves extras são recusados', () => {
  assert.ok(
    hasError(
      withOnline((b) => (b.heading.title = '')),
      `${OP}.heading.title`
    )
  );
  assert.ok(
    errorsOf(
      withOnline((b) => {
        asRecord(b).snapshot = { total: 1 };
      })
    ).length > 0
  );
  assert.ok(
    errorsOf(
      withOnline((b) => {
        asRecord(b).items = [];
      })
    ).length > 0
  );
});

test('online tolerante: repara sem derrubar a home', () => {
  const sane = (c: IPortalContent) => sanitizePortalContent(c);
  const find = (c: IPortalContent) =>
    blocks(c).find((b) => b?.type === 'online') as
      | IPortalOnlineBlock
      | undefined;

  const ok = sane(withOnline());
  assert.notEqual(ok, PORTAL_CONTENT);
  assert.deepEqual(find(ok), online());

  // limit clamped / defaulted
  const limitOf = (v: unknown) =>
    find(
      sane(withOnline((b) => ((asRecord(b) as { limit: unknown }).limit = v)))
    )?.limit;
  assert.equal(limitOf(0), 1);
  assert.equal(limitOf(-5), 1);
  assert.equal(limitOf(999), 50);
  assert.equal(limitOf(7.6), 8);
  assert.equal(limitOf('x'), 20);
  assert.equal(limitOf(NaN), 20);
  assert.equal(limitOf(undefined), 20);

  // bad switches turn on; real false stays
  const switches = find(
    sane(
      withOnline((b) => {
        (b.show as Record<string, unknown>).now = 'x';
        (b.show as Record<string, unknown>).record = false;
        delete (b.show as Record<string, unknown>).totals;
      })
    )
  );
  assert.deepEqual(switches?.show, {
    now: true,
    last24h: true,
    record: false,
    totals: true,
  });

  // derived snapshot and unknown keys are stripped
  const stripped = find(
    sane(
      withOnline((b) => {
        asRecord(b).snapshot = { total: 9 };
        asRecord(b).items = [1];
      })
    )
  );
  assert.ok(stripped);
  assert.ok(!('snapshot' in stripped));
  assert.ok(!('items' in stripped));

  // garbage heading / show: default title, block stays
  const junk = withOnline();
  const target = junk.rows[junk.rows.length - 1].blocks[0] as unknown as Record<
    string,
    unknown
  >;
  target.heading = 5;
  target.show = null;
  target.limit = {};
  const junked = sane(junk);
  assert.notEqual(junked, PORTAL_CONTENT);
  assert.deepEqual(find(junked), online());

  // a stored button / index title is dropped (the block has no index)
  const button = find(
    sane(
      withOnline((b) => {
        b.heading.action = 'Ver todas';
        b.heading.indexTitle = 'Todas';
      })
    )
  );
  assert.equal(button?.heading.action, '');

  // unknown types are still dropped; the result is valid in the strict gate
  assert.deepEqual(errorsOf(sane(withOnline())), []);
  assert.deepEqual(
    errorsOf(
      sane(
        withOnline((b) => {
          (asRecord(b) as { limit: unknown }).limit = 500;
          asRecord(b).snapshot = {};
        })
      )
    ),
    []
  );
});

if (failed > 0) {
  console.error(`\n${failed} falha(s)`);
  process.exit(1);
}
