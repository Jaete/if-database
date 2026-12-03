/**
 * Pure rules of the portal editor panel: ids, dialog identifiers, error
 * paths and the "add editor" checks. `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { validatePortalContent } from '../lib/portalValidate';
import {
  dialogKeyProblem,
  moveEntry,
  newItemId,
  nextDialogKey,
  renameKey,
} from '../components/PortalEditor/listOps';
import { describePath, labelOfPath } from '../components/PortalEditor/labels';
import { itemIdOfPath, setIn } from '../components/PortalEditor/paths';
import {
  PORTAL_SECTIONS,
  sectionOfPath,
} from '../components/PortalEditor/sections';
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

test('renameKey and moveEntry keep the order of the other keys', () => {
  const record = { a: 1, b: 2, c: 3 };
  assert.deepEqual(Object.keys(renameKey(record, 'b', 'z')), ['a', 'z', 'c']);
  assert.equal(renameKey(record, 'b', 'z').z, 2);
  assert.deepEqual(Object.keys(moveEntry(record, 'c', -1)), ['a', 'c', 'b']);
  assert.deepEqual(Object.keys(moveEntry(record, 'a', -1)), ['a', 'b', 'c']);
  assert.deepEqual(Object.keys(moveEntry(record, 'c', 1)), ['a', 'b', 'c']);
  assert.deepEqual(record, { a: 1, b: 2, c: 3 });
});

test('itemIdOfPath finds the id of the item (list or dialog)', () => {
  const content = PORTAL_CONTENT;
  assert.equal(itemIdOfPath(content, 'steps.1.title'), content.steps[1].id);
  assert.equal(
    itemIdOfPath(content, 'quests.0.action.href'),
    content.quests[0].id
  );
  assert.equal(itemIdOfPath(content, 'sections.regras.title'), 'regras');
  assert.equal(itemIdOfPath(content, 'sections.regras'), 'regras');
  assert.equal(itemIdOfPath(content, 'sections'), null);
  assert.equal(itemIdOfPath(content, 'hero.lines.0'), null);
  assert.equal(itemIdOfPath(content, 'logo'), null);
  assert.equal(itemIdOfPath(content, 'steps.99.title'), null);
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
  assert.equal(labelOfPath('steps[1].action.label'), 'Item 2 · Texto do botão');
  assert.equal(labelOfPath('headings.agenda.action'), 'Botão “ver todas”');
  assert.equal(labelOfPath('footer.quote.1'), 'Citação 2');
  assert.equal(labelOfPath('socials.0.href'), 'Item 1 · Link');
});

test('every field the forms edit has a readable name and a section', () => {
  const c = PORTAL_CONTENT;
  const paths = [
    'logo',
    'eyebrow',
    'hero.image',
    'hero.label',
    'hero.lines.0',
    'journeyTitle',
    'worldTitle',
    'labels.steps',
    'labels.regions',
    'labels.characters',
    ...Object.keys(c.headings).flatMap((key) =>
      ['icon', 'title', 'action', 'indexTitle'].map(
        (field) => `headings.${key}.${field}`
      )
    ),
    ...['label', 'icon', 'href', 'section'].map((f) => `nav.0.${f}`),
    ...['key', 'title', 'copy', 'action.label', 'action.href'].map((f) =>
      f === 'key' ? 'sections.regras' : `sections.regras.${f}`
    ),
    ...[
      'symbol',
      'title',
      'subtitle',
      'copy',
      'action.label',
      'action.href',
      'image',
      'focusY',
    ].map((f) => `steps.0.${f}`),
    ...['symbol', 'title', 'subtitle', 'copy', 'image', 'tone'].map(
      (f) => `regions.0.${f}`
    ),
    ...['symbol', 'title', 'status', 'preview', 'copy', 'image'].map(
      (f) => `quests.0.${f}`
    ),
    ...['date', 'title', 'copy', 'image'].map((f) => `news.0.${f}`),
    ...['day', 'month', 'title', 'subtitle', 'copy', 'image'].map(
      (f) => `events.0.${f}`
    ),
    ...['symbol', 'title', 'role', 'copy', 'image', 'tone'].map(
      (f) => `characters.0.${f}`
    ),
    ...[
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
    ].map((f) => `topics.0.${f}`),
    'map.image',
    'map.eyebrow',
    'map.title',
    'map.items.0',
    'map.action.label',
    'map.action.href',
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
    // A raw path ("steps.title") means the label fell through.
    assert.ok(!field.includes('.'), `${path}: label "${field}"`);
  }
  // Each section of the index owns at least one of those paths.
  const owned = new Set(paths.map((p) => sectionOfPath(p)));
  for (const section of PORTAL_SECTIONS) {
    assert.ok(owned.has(section.id), `${section.id}: no path`);
  }
});

test('server error paths land on a section (every list)', () => {
  const broken = clone(PORTAL_CONTENT);
  let content = broken;
  for (const key of [
    'steps',
    'regions',
    'quests',
    'news',
    'events',
    'characters',
    'topics',
  ] as const) {
    content = setIn(content, `${key}.0.title`, '');
  }
  content = setIn(content, 'socials.0.href', 'nope');
  content = setIn(content, 'sections.regras.title', '');
  content = setIn(content, 'headings.quests.title', '');
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  if (result.ok) return;
  for (const error of result.errors) {
    assert.notEqual(sectionOfPath(error.path), null, error.path);
  }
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

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  process.exit(1);
}
console.log('portalEditor: all ok');
