/**
 * Pure rules of the portal editor panel: ids, dialog identifiers, error
 * paths and the "add editor" checks. `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { PORTAL_CONTENT } from '../lib/portalContent';
import type { IPortalContent, IPortalBlock } from '../db/portal/portal';
import { validatePortalContent } from '../lib/portalValidate';
import {
  dialogKeyProblem,
  moveEntry,
  moveItemTo,
  newItemId,
  nextDialogKey,
  renameKey,
} from '../components/PortalEditor/listOps';
import {
  changedScreens,
  describePath,
  diffPortal,
  labelOfPath,
} from '../components/PortalEditor/labels';
import { itemIdOfPath, setIn } from '../components/PortalEditor/paths';
import {
  PORTAL_BLOCK_DEFS,
  PORTAL_SECTIONS,
  blockNames,
  blockScreen,
  listBlocks,
  portalAnchorSuggestions,
  screenName,
  sectionOfPath,
} from '../components/PortalEditor/sections';
import {
  makeBlank,
  placeBlock,
  removeBlock,
  swapSides,
} from '../components/PortalEditor/rows';
import { measurePortalJson, PORTAL_JSON_MAX } from '../lib/portalLimits';
import {
  checkEditorName,
  editorFailureMessage,
} from '../components/PortalEditor/editorsLogic';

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

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** The block `id` of a content, narrowed by the caller's `type`. */
const blockOf = (content: IPortalContent, id: string): IPortalBlock => {
  const found = listBlocks(content).find((b) => b.block.id === id);
  assert.ok(found, id);
  return found.block;
};
/** `rows.N.blocks.M` of a block id. */
const baseOf = (content: IPortalContent, id: string) => {
  const found = listBlocks(content).find((b) => b.block.id === id);
  assert.ok(found, id);
  return `rows.${found.row}.blocks.${found.side}`;
};

test('newItemId follows the validator id pattern and is not repeated', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const id = newItemId('quest');
    assert.match(id, /^[a-z0-9-]{1,64}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
});

test('nextDialogKey picks the first free dialogo-N', () => {
  assert.equal(nextDialogKey([]), 'dialogo-1');
  assert.equal(nextDialogKey(['a', 'b']), 'dialogo-3');
  assert.equal(nextDialogKey(['dialogo-2', 'x']), 'dialogo-3');
  assert.equal(nextDialogKey(['dialogo-1', 'dialogo-2']), 'dialogo-3');
});

test('dialogKeyProblem: pattern, length and duplicates', () => {
  assert.equal(dialogKeyProblem('regras', 'regras', ['regras']), null);
  assert.equal(dialogKeyProblem('novo-1', 'regras', ['regras']), null);
  assert.equal(dialogKeyProblem('', 'regras', ['regras']), 'invalid');
  assert.equal(dialogKeyProblem('Regras', 'regras', ['regras']), 'invalid');
  assert.equal(dialogKeyProblem('com espaço', 'a', ['a']), 'invalid');
  assert.equal(dialogKeyProblem('á', 'a', ['a']), 'invalid');
  assert.equal(dialogKeyProblem('a'.repeat(33), 'a', ['a']), 'invalid');
  assert.equal(dialogKeyProblem('a'.repeat(32), 'a', ['a']), null);
  assert.equal(dialogKeyProblem('b', 'a', ['a', 'b']), 'taken');
});

test('dialogKeyProblem refuses block ids, reserved ids and "-titulo"', () => {
  const blocks = ['guia', 'noticias-2'];
  assert.equal(dialogKeyProblem('guia', 'a', ['a'], blocks), 'reserved');
  assert.equal(dialogKeyProblem('noticias-2', 'a', ['a'], blocks), 'reserved');
  assert.equal(dialogKeyProblem('inicio', 'a', ['a'], blocks), 'reserved');
  assert.equal(dialogKeyProblem('nav', 'a', ['a'], blocks), 'reserved');
  assert.equal(dialogKeyProblem('titulo', 'a', ['a'], blocks), 'reserved');
  assert.equal(
    dialogKeyProblem('portal-detail-title', 'a', ['a'], blocks),
    'reserved'
  );
  assert.equal(dialogKeyProblem('guia-titulo', 'a', ['a'], blocks), 'reserved');
  assert.equal(dialogKeyProblem('regras', 'a', ['a'], blocks), null);
  // Without the block list the old rules apply.
  assert.equal(dialogKeyProblem('guia', 'a', ['a']), null);
});

test('renameKey and moveEntry keep the order of the other keys', () => {
  const record = { a: 1, b: 2, c: 3 };
  assert.deepEqual(Object.keys(renameKey(record, 'b', 'z')), ['a', 'z', 'c']);
  assert.equal(renameKey(record, 'b', 'z').z, 2);
  assert.deepEqual(Object.keys(moveEntry(record, 'c', -1)), ['a', 'c', 'b']);
  assert.deepEqual(Object.keys(moveEntry(record, 'a', -1)), ['a', 'b', 'c']);
  assert.deepEqual(Object.keys(moveEntry(record, 'c', 1)), ['a', 'b', 'c']);
  assert.deepEqual(record, { a: 1, b: 2, c: 3 });
});

test('itemIdOfPath finds the id of the item (list, block item or dialog)', () => {
  const content = PORTAL_CONTENT;
  const steps = blockOf(content, 'guia');
  const quests = blockOf(content, 'aventuras');
  assert.ok(steps.type === 'steps' && quests.type === 'quests');
  assert.equal(itemIdOfPath(content, 'nav.1.label'), content.nav[1].id);
  assert.equal(
    itemIdOfPath(content, `${baseOf(content, 'guia')}.items.1.title`),
    steps.items[1].id
  );
  assert.equal(
    itemIdOfPath(
      content,
      `${baseOf(content, 'aventuras')}.items.0.action.href`
    ),
    quests.items[0].id
  );
  // Not the row: a path in the block but outside its items has no item.
  assert.equal(
    itemIdOfPath(content, `${baseOf(content, 'aventuras')}.heading.title`),
    null
  );
  assert.equal(itemIdOfPath(content, 'rows.2.blocks.0'), null);
  assert.equal(itemIdOfPath(content, 'sections.regras.title'), 'regras');
  assert.equal(itemIdOfPath(content, 'sections.regras'), 'regras');
  assert.equal(itemIdOfPath(content, 'sections'), null);
  assert.equal(itemIdOfPath(content, 'hero.lines.0'), null);
  assert.equal(itemIdOfPath(content, 'logo'), null);
  assert.equal(itemIdOfPath(content, 'rows.0.blocks.0.items.99.title'), null);
});

test('describePath names the dialog, the item and the field', () => {
  assert.deepEqual(describePath('sections.regras.title'), {
    section: 'Diálogos do menu',
    item: null,
    field: 'Diálogo regras · Título',
  });
  assert.equal(
    describePath('sections.regras.action.href').field,
    'Diálogo regras · Link do botão'
  );
  assert.equal(
    describePath('sections.Mau Nome').field,
    'Diálogo Mau Nome · Identificador'
  );
  assert.equal(labelOfPath('footer.quote.1'), 'Citação 2');
  assert.equal(labelOfPath('socials.0.href'), 'Item 1 · Link');
});

test('describePath inside a block: name (ordinal only if the type repeats), item, field', () => {
  const content = clone(PORTAL_CONTENT);
  const news = baseOf(content, 'avisos');
  assert.deepEqual(describePath(`${news}.items[1].title`, content), {
    section: 'Notícias',
    item: 2,
    field: 'Título',
  });
  assert.equal(
    labelOfPath(`${baseOf(content, 'guia')}.items[1].action.label`, content),
    'Item 2 · Texto do botão'
  );
  assert.equal(
    labelOfPath(`${news}.heading.action`, content),
    'Botão “ver todas”'
  );
  assert.equal(
    labelOfPath(`${baseOf(content, 'eventos')}.heading.indexTitle`, content),
    'Título da janela “ver todas”'
  );
  assert.equal(
    labelOfPath(`${baseOf(content, 'mapa')}.items.1`, content),
    'Itens da lista 2'
  );
  assert.equal(
    labelOfPath(`${baseOf(content, 'mapa')}.action.href`, content),
    'Link do botão'
  );
  // Repeated type: ordinals in reading order.
  content.rows = placeBlock(
    content.rows,
    { block: makeBlank('news', 'noticias') },
    { kind: 'gap', index: 0 }
  );
  assert.equal(
    describePath(`${baseOf(content, 'noticias')}.items.0.title`, content)
      .section,
    'Notícias 1'
  );
  assert.equal(
    describePath(`${baseOf(content, 'avisos')}.items.0.title`, content).section,
    'Notícias 2'
  );
});

test('describePath of rows and empty slots goes to "Organizar a home"', () => {
  const content = clone(PORTAL_CONTENT);
  content.rows = removeBlock(content.rows, 'avisos');
  const path = 'rows[2].blocks[1]';
  assert.equal(describePath(path, content).section, 'Organizar a home');
  assert.equal(describePath(path, content).field, 'Linha 3 · direita (vazio)');
  assert.equal(sectionOfPath(path, content), 'organizar');
  assert.equal(describePath('rows', content).field, 'Linhas da home');
});

test('sectionOfPath: rows.N.blocks.M.* goes to bloco:<id>', () => {
  const content = clone(PORTAL_CONTENT);
  assert.equal(
    sectionOfPath(`${baseOf(content, 'avisos')}.items.0.title`, content),
    'bloco:avisos'
  );
  assert.equal(
    sectionOfPath('rows[0].blocks[0].items[1].action.href', content),
    'bloco:guia'
  );
  assert.equal(sectionOfPath('rows.2.blocks.0', content), 'bloco:aventuras');
  // The same path follows the block after it moved.
  content.rows = swapSides(content.rows, 'linha-3');
  assert.equal(sectionOfPath('rows.2.blocks.0.title', content), 'bloco:avisos');
  // Without the content, or an index out of range: the arrangement screen.
  assert.equal(sectionOfPath('rows.0.blocks.0.title'), 'organizar');
  assert.equal(sectionOfPath('rows.99.blocks.0.title', content), 'organizar');
  assert.equal(sectionOfPath('rows.0.kind', content), 'organizar');
  // Fixed sections.
  assert.equal(sectionOfPath('nav.0.label'), 'menu');
  assert.equal(sectionOfPath('sections.regras.title'), 'dialogos');
  assert.equal(sectionOfPath('hero.lines.0'), 'topo');
  assert.equal(sectionOfPath('footer.quote.0'), 'rodape');
  assert.equal(sectionOfPath('socials.0.href'), 'rodape');
  assert.equal(sectionOfPath('headings.quests.title'), null);
  assert.equal(sectionOfPath('schemaVersion'), null);
});

test('screenName: block names, arrangement and fixed screens', () => {
  const content = PORTAL_CONTENT;
  assert.equal(screenName(blockScreen('guia'), content), 'Guia do jogador');
  assert.equal(screenName('organizar', content), 'Organizar a home');
  assert.equal(screenName('menu', content), 'Menu');
  assert.equal(screenName('bloco:nope', content), 'Bloco');
});

test('every field of every block type has a readable name and its block', () => {
  const content = clone(PORTAL_CONTENT);
  const listFields: Record<string, string[]> = {
    steps: [
      'symbol',
      'title',
      'subtitle',
      'copy',
      'action.label',
      'action.href',
      'image',
      'focusY',
    ],
    regions: ['symbol', 'title', 'subtitle', 'copy', 'image', 'tone'],
    quests: ['symbol', 'title', 'status', 'preview', 'copy', 'image'],
    news: ['date', 'title', 'copy', 'image'],
    events: ['day', 'month', 'title', 'subtitle', 'copy', 'image'],
    characters: ['symbol', 'title', 'role', 'copy', 'image', 'tone'],
    topics: [
      'icon',
      'category',
      'label',
      'title',
      'author',
      'copy',
      'replies',
      'views',
      'lastPoster',
      'lastWhen',
    ],
  };
  const blockFields: Record<string, string[]> = {
    steps: ['title', 'label'],
    regions: ['title', 'label'],
    quests: [
      'heading.icon',
      'heading.title',
      'heading.action',
      'heading.indexTitle',
    ],
    news: [
      'heading.icon',
      'heading.title',
      'heading.action',
      'heading.indexTitle',
    ],
    events: [
      'heading.icon',
      'heading.title',
      'heading.action',
      'heading.indexTitle',
    ],
    topics: [
      'heading.icon',
      'heading.title',
      'heading.action',
      'heading.indexTitle',
    ],
    characters: [
      'heading.icon',
      'heading.title',
      'heading.action',
      'heading.indexTitle',
      'label',
    ],
    map: [
      'image',
      'eyebrow',
      'title',
      'items.0',
      'action.label',
      'action.href',
    ],
  };
  for (const { block, row, side } of listBlocks(content)) {
    const base = `rows.${row}.blocks.${side}`;
    const paths = [
      ...(blockFields[block.type] ?? []).map((f) => `${base}.${f}`),
      ...(listFields[block.type] ?? []).map((f) => `${base}.items.0.${f}`),
    ];
    for (const path of paths) {
      const described = describePath(path, content);
      assert.equal(sectionOfPath(path, content), blockScreen(block.id), path);
      assert.equal(described.section, blockNames(content).get(block.id), path);
      // A raw path ("heading.title") means the label fell through.
      assert.ok(
        !described.field.includes('.'),
        `${path}: "${described.field}"`
      );
    }
  }
});

test('every fixed field has a readable name and a section', () => {
  const paths = [
    'logo',
    'eyebrow',
    'hero.image',
    'hero.label',
    'hero.lines.0',
    ...['label', 'icon', 'href', 'section'].map((f) => `nav.0.${f}`),
    ...['key', 'title', 'copy', 'action.label', 'action.href'].map((f) =>
      f === 'key' ? 'sections.regras' : `sections.regras.${f}`
    ),
    'footer.image',
    'footer.quote',
    'footer.quote.0',
    'footer.communityTitle',
    ...['name', 'icon', 'href'].map((f) => `socials.0.${f}`),
  ];
  for (const path of paths) {
    const { section, field } = describePath(path);
    assert.notEqual(sectionOfPath(path), null, `${path}: no section`);
    assert.notEqual(section, 'Conteúdo', `${path}: section name`);
    assert.ok(!field.includes('.'), `${path}: label "${field}"`);
  }
  const owned = new Set(paths.map((p) => sectionOfPath(p)));
  for (const section of PORTAL_SECTIONS) {
    assert.ok(owned.has(section.id), `${section.id}: no path`);
  }
  assert.deepEqual(
    PORTAL_SECTIONS.map((s) => s.id),
    ['topo', 'menu', 'dialogos', 'rodape']
  );
});

test('server error paths land on a screen (every block type, fixed ones)', () => {
  let content = clone(PORTAL_CONTENT);
  for (const { block, row, side } of listBlocks(content)) {
    const base = `rows.${row}.blocks.${side}`;
    content = setIn(
      content,
      block.type === 'map' ? `${base}.title` : `${base}.items.0.title`,
      ''
    );
  }
  content = setIn(content, 'socials.0.href', 'nope');
  content = setIn(content, 'sections.regras.title', '');
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  if (result.ok) return;
  const screens = new Set<string>();
  for (const error of result.errors) {
    const screen = sectionOfPath(error.path, content);
    assert.notEqual(screen, null, error.path);
    screens.add(screen!);
  }
  for (const { block } of listBlocks(content)) {
    assert.ok(screens.has(blockScreen(block.id)), block.id);
  }
});

test('an empty slot is an error on the arrangement screen', () => {
  const content = clone(PORTAL_CONTENT);
  // A pair with an empty slot only exists when the user makes it.
  content.rows = content.rows.map((row) =>
    row.id === 'linha-3' ? { ...row, blocks: [row.blocks[0], null] } : row
  );
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(
    result.errors.some(
      (e) =>
        sectionOfPath(e.path, content) === 'organizar' &&
        /bloco/.test(e.message)
    ),
    JSON.stringify(result.errors)
  );
});

test('removing the target of a link: "Esse destino não existe mais" (strict)', () => {
  const content = clone(PORTAL_CONTENT);
  content.rows = removeBlock(content.rows, 'mundo');
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  if (result.ok) return;
  const broken = result.errors.filter((e) =>
    /Esse destino não existe mais/.test(e.message)
  );
  // nav, the Bestiário dialog and the map button pointed to #mundo.
  assert.equal(broken.length, 3, JSON.stringify(result.errors));
  assert.ok(broken.some((e) => e.path.startsWith('nav[3]')));
  // Each error goes to the screen where it is fixed.
  assert.deepEqual(
    new Set(broken.map((e) => sectionOfPath(e.path, content))),
    new Set(['menu', 'dialogos', 'bloco:mapa'])
  );
});

test('portalAnchorSuggestions: start, blocks by name (ordinal), dialogs', () => {
  const content = clone(PORTAL_CONTENT);
  content.rows = placeBlock(
    content.rows,
    { block: makeBlank('news', 'noticias') },
    { kind: 'gap', index: 0 }
  );
  const suggestions = portalAnchorSuggestions(content);
  assert.deepEqual(suggestions[0], {
    value: '#inicio',
    label: 'Início (#inicio)',
  });
  assert.deepEqual(
    suggestions.find((s) => s.value === '#noticias'),
    { value: '#noticias', label: 'Notícias 1 (#noticias)' }
  );
  assert.equal(
    suggestions.find((s) => s.value === '#avisos')?.label,
    'Notícias 2 (#avisos)'
  );
  assert.equal(
    suggestions.find((s) => s.value === '#guia')?.label,
    'Guia do jogador (#guia)'
  );
  assert.ok(suggestions.some((s) => s.value === '#sistema'));
});

test('spotlight: blank() plus one valid slide validates; ads need a slide', () => {
  const content = clone(PORTAL_CONTENT);
  const mesa = makeBlank('spotlight', 'mesa');
  if (mesa.type !== 'spotlight') throw new Error('type');
  mesa.items.push({
    id: 'slide-a1',
    image: PORTAL_CONTENT.hero.image,
    alt: 'Cartaz',
    href: null,
  });
  mesa.ads.show = true;
  content.rows.push({ id: 'linha-mesa', kind: 'single', blocks: [mesa] });
  {
    const r = validatePortalContent(content);
    assert.equal(r.ok, true, JSON.stringify(r));
  }
  mesa.items = [];
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  mesa.ads.show = false;
  assert.equal(validatePortalContent(content).ok, true);
  mesa.items.push({
    id: 'slide-a1',
    image: 'https://i.ibb.co/x.png',
    alt: '',
    href: null,
  });
  assert.equal(validatePortalContent(content).ok, false);
});

test('spotlight: error paths have readable labels', () => {
  for (const path of [
    'rows[0].blocks[0].plot.text',
    'rows[0].blocks[0].recent.pairLimit',
  ]) {
    const label = labelOfPath(path);
    assert.ok(label && !/^(text|pairLimit)$/.test(label), path);
  }
});

test('online: error paths have readable labels', () => {
  const content = clone(PORTAL_CONTENT);
  content.rows.push({
    id: 'linha-online',
    kind: 'single',
    blocks: [makeBlank('online', 'online')],
  });
  const at = content.rows.length - 1;
  for (const [rest, expected] of [
    ['limit', 'Nomes em “Online agora”'],
    ['show.now', 'Mostrar online agora'],
    ['heading.title', 'Título'],
  ] as const) {
    assert.equal(
      labelOfPath(`rows[${at}].blocks[0].${rest}`, content),
      expected,
      rest
    );
  }
});

test('PORTAL_BLOCK_DEFS covers the ten types with unique id prefixes', () => {
  const types = Object.keys(PORTAL_BLOCK_DEFS);
  assert.equal(types.length, 10);
  assert.equal(
    new Set(types.map((t) => PORTAL_BLOCK_DEFS[t as 'map'].idPrefix)).size,
    10
  );
});

// ── Diff and "what changed" (by block id) ─────────────────────────

test('diffPortal: no differences, same labels as the form', () => {
  assert.deepEqual(diffPortal(PORTAL_CONTENT, clone(PORTAL_CONTENT)), []);
});

test('diffPortal: a field of a block, matched by id even after moving', () => {
  const theirs = clone(PORTAL_CONTENT);
  const mine = clone(PORTAL_CONTENT);
  mine.rows = swapSides(mine.rows, 'linha-3');
  const base = baseOf(mine, 'avisos');
  const edited = setIn(mine, `${base}.items.0.title`, 'Outro título');
  const rows = diffPortal(theirs, edited);
  const field = rows.find((r) => r.key.startsWith('avisos:'));
  assert.ok(field, JSON.stringify(rows.map((r) => r.key)));
  assert.equal(field.label, 'Notícias › Item 1 · Título');
  assert.equal(field.mine, 'Outro título');
  assert.ok(rows.some((r) => r.label === 'Ordem da home'));
  // No other difference: swapping sides alone is only the order.
  assert.equal(rows.length, 2);
});

test('diffPortal: order, block added and block removed', () => {
  const theirs = clone(PORTAL_CONTENT);
  const mine = clone(PORTAL_CONTENT);
  mine.rows = placeBlock(
    mine.rows,
    { blockId: 'mapa' },
    { kind: 'gap', index: 0 }
  );
  assert.deepEqual(
    diffPortal(theirs, mine).map((r) => r.label),
    ['Ordem da home']
  );
  mine.rows = removeBlock(mine.rows, 'forum');
  mine.rows = placeBlock(
    mine.rows,
    { block: makeBlank('news', 'noticias') },
    { kind: 'gap', index: 1 }
  );
  const labels = diffPortal(theirs, mine).map((r) => r.label);
  assert.ok(labels.includes('Bloco Postagens removido'), labels.join('|'));
  assert.ok(labels.includes('Bloco Notícias 1 adicionado'), labels.join('|'));
  assert.ok(labels.includes('Ordem da home'));
});

test('diffPortal: a fixed field keeps its section name', () => {
  const mine = setIn(clone(PORTAL_CONTENT), 'nav.0.label', 'Casa');
  const rows = diffPortal(PORTAL_CONTENT, mine);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, 'Menu › Item 1 · Rótulo');
});

test('changedScreens: by block id, order signal, names', () => {
  const draft = clone(PORTAL_CONTENT);
  assert.equal(changedScreens(draft, PORTAL_CONTENT).ids.size, 0);
  assert.equal(changedScreens(draft, PORTAL_CONTENT).orderChanged, false);

  const edited = setIn(draft, `${baseOf(draft, 'avisos')}.heading.title`, 'X');
  const a = changedScreens(edited, PORTAL_CONTENT);
  assert.deepEqual([...a.ids], ['bloco:avisos']);
  assert.deepEqual(a.names, ['Notícias']);
  assert.equal(a.orderChanged, false);

  // A swap only changes the order, not the content of the blocks.
  const swapped = { ...draft, rows: swapSides(draft.rows, 'linha-3') };
  const b = changedScreens(swapped, PORTAL_CONTENT);
  assert.equal(b.orderChanged, true);
  assert.deepEqual([...b.ids], ['organizar']);
  assert.deepEqual(b.names, ['Ordem da home']);

  // Fixed sections, an added block and a removed one.
  const c0 = setIn(draft, 'logo', '/portal/hero.webp');
  const c = {
    ...c0,
    rows: removeBlock(
      placeBlock(
        c0.rows,
        { block: makeBlank('news', 'noticias') },
        { kind: 'gap', index: 0 }
      ),
      'forum'
    ),
  };
  const d = changedScreens(c, PORTAL_CONTENT);
  assert.ok(d.ids.has('topo'));
  assert.ok(d.ids.has('bloco:noticias'));
  assert.ok(d.names.includes('Topo e hero'));
  assert.ok(d.names.includes('Notícias 1 (novo)'), d.names.join('|'));
  assert.ok(d.names.includes('Postagens (removido)'), d.names.join('|'));
});

test('the size meter input: the home is far from the limit', () => {
  const bytes = measurePortalJson(PORTAL_CONTENT);
  assert.ok(bytes !== null && bytes > 1000);
  assert.ok(bytes < PORTAL_JSON_MAX * 0.75);
  assert.equal(measurePortalJson(undefined), 0);
});

test('checkEditorName: empty, owner, duplicate, free', () => {
  const owners = ['jaete', 'Nocturne'];
  const editors = ['Ana'];
  assert.equal(checkEditorName('  ', owners, editors).problem, 'empty');
  assert.equal(checkEditorName('JAETE', owners, editors).problem, 'owner');
  assert.equal(checkEditorName('nocturne', owners, editors).problem, 'owner');
  assert.equal(checkEditorName(' ana ', owners, editors).problem, 'duplicate');
  assert.deepEqual(checkEditorName(' bia ', owners, editors), {
    problem: null,
    username: 'bia',
  });
});

test('editorFailureMessage uses the server text when it knows the case', () => {
  assert.equal(
    editorFailureMessage(404, 'Esse usuário não existe no app.', 'add'),
    'Esse usuário não existe no app.'
  );
  assert.equal(
    editorFailureMessage(409, 'Essa pessoa já é editora.', 'add'),
    'Essa pessoa já é editora.'
  );
  assert.match(editorFailureMessage(403, 'x', 'add'), /donos/);
  assert.match(editorFailureMessage(0, undefined, 'add'), /adicionar/);
  assert.match(editorFailureMessage(500, undefined, 'remove'), /remover/);
});

test('moveItemTo: gap between items, counted before the move', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItemTo(list, 0, 3), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItemTo(list, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveItemTo(list, 1, 4), ['a', 'c', 'd', 'b']);
  assert.equal(moveItemTo(list, 1, 1), list, 'gap right above: no-op');
  assert.equal(moveItemTo(list, 1, 2), list, 'gap right below: no-op');
  assert.equal(moveItemTo(list, 9, 0), list);
  assert.deepEqual(list, ['a', 'b', 'c', 'd'], 'does not mutate');
});

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  process.exit(1);
}
console.log('portalEditor: all ok');
