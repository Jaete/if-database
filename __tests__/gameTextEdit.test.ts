// npx tsx __tests__/gameTextEdit.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { abilityPost, spellPost } from '../lib/classPost';
import { matchesDocument, validateKitEdit } from '../lib/classKitEdits';
import { fromBbcode, toBbcode } from '../lib/gameText/bbcode';
import { normalizeClassBody } from '../lib/gameText/classBody';
import { pasteEdit, textEdit, type TTextAction } from '../lib/gameText/edit';
import { asSaved, normalize } from '../lib/gameText/normalize';
import { parse } from '../lib/gameText/parse';
import { clearedSchool, withSchools } from '../lib/spellForm';
import type { IClassKit } from '../db/classes/classKit.d';

/** `⟦` and `⟧` mark the selection. */
function run(action: TTextAction, marked: string) {
  const start = marked.indexOf('⟦');
  const end = marked.indexOf('⟧') - 1;
  const value = marked.replace(/[⟦⟧]/g, '');
  const edit = textEdit(action, value, start, end);
  return value.slice(0, edit.from) + edit.insert + value.slice(edit.to);
}

test('barra: negrito e itálico ligam e desligam', () => {
  assert.equal(run('bold', 'um ⟦dois⟧ três'), 'um **dois** três');
  assert.equal(run('bold', 'um **⟦dois⟧** três'), 'um dois três');
  assert.equal(run('italic', '**⟦a⟧**'), '***a***');
  assert.equal(run('italic', '***⟦a⟧***'), '**a**');
  assert.equal(run('bold', 'a⟦ b ⟧c'), 'a **b** c');
  assert.equal(run('bold', '⟦- um\n- dois⟧'), '- **um**\n- **dois**');
  assert.equal(run('bold', '⟦⟧'), '**texto**');
});

test('barra: título, lista e tabela', () => {
  assert.equal(run('heading', 'a\n⟦Título⟧'), 'a\n## Título');
  assert.equal(run('heading', '## ⟦a⟧'), '### a');
  assert.equal(run('heading', '### ⟦a⟧'), 'a');
  assert.equal(run('list', '⟦um\n\ndois⟧'), '- um\n\n- dois');
  assert.equal(run('list', '⟦- um\n- dois⟧'), 'um\ndois');
  assert.equal(run('list', '⟦⟧'), '- ');
  for (const marked of ['⟦⟧', 'antes⟦⟧', 'antes⟦⟧\ndepois', 'a\n\n⟦⟧']) {
    const blocks = parse(run('table', marked));
    assert.equal(blocks.filter((b) => b.type === 'table').length, 1, marked);
  }
});

const paste = (text: string) =>
  pasteEdit('', 0, 0, text, 20000)?.insert ?? text;

test('colar do Word', () => {
  const out = paste('Pode:\r\n·\u00a0\u00a0\u00a0 um\r\n•\tdois');
  assert.equal(out, 'Pode:\n·    um\n• dois');
  assert.deepEqual(
    parse(out).map((b) => b.type),
    ['p', 'list']
  );
});

test('colar do Docs', () => {
  const out = paste('Título\u00a0aqui\n\n• um\n• dois\u2028fim');
  assert.equal(out, 'Título aqui\n\n• um\n• dois\nfim');
});

test('colar do fórum', () => {
  assert.equal(
    paste('[b]PV:[/b] 10\n[list]\n[*]um\n[*][i]dois[/i]\n[/list]'),
    '**PV:** 10\n\n- um\n- *dois*'
  );
  assert.equal(paste('[color=red]a[/color]\r\n'), '[color=red]a[/color]\r\n');
});

test('colar não junta o trecho ao que já estava escrito', () => {
  assert.equal(
    pasteEdit('a', 1, 1, '\n\n[b]x[/b]\n', 100)?.insert,
    '\n\n**x**\n'
  );
  assert.equal(
    pasteEdit('Pode:', 5, 5, '[list][*]um[/list]', 100)?.insert,
    '\n- um'
  );
});

test('colar texto limpo fica com o navegador', () => {
  assert.equal(pasteEdit('', 0, 0, 'a\nb', 100), null);
  assert.equal(pasteEdit('abc', 0, 0, '[b]xx[/b]', 5)?.insert, '**');
});

const SAMPLES = [
  '**PV:** 10\n\n*nota*',
  '- um\n- **dois**',
  '1. um\n2. dois',
  'Pode:\n- um\n  - dois',
  '***a*** e **b** *c*',
];

test('ida e volta do BBCode e normalizar duas vezes', () => {
  for (const text of SAMPLES) {
    const back = fromBbcode(toBbcode(text));
    assert.equal(toBbcode(back), toBbcode(text), text);
    assert.equal(normalize(normalize(back)), normalize(back), text);
    assert.equal(asSaved(asSaved(text, true), true), asSaved(text, true));
  }
});

const kit = {
  name: 'Teste',
  description: ['a'],
  sharedRules: ['a'],
  info: [],
  stances: [],
  progression: [],
  choiceSets: [],
  archetypes: [],
  powers: [
    {
      id: 'p',
      name: 'Golpe',
      level: 1,
      origin: 'base',
      tags: [],
      requires: [],
      description: '[b]a[/b]',
      tables: [{ head: ['x'], rows: [['1']] }],
    },
  ],
} as unknown as IClassKit;

test('servidor: o que a prévia mostra é o que grava', () => {
  const raw = '  [b]A[/b]\r\n\r\n\r\n\tb\u00a0c  ';
  assert.equal(
    validateKitEdit(kit, { target: 'class', field: 'rules' }, raw),
    asSaved(raw, true)
  );
  assert.equal(
    validateKitEdit(kit, { target: 'power:p', field: 'description' }, raw),
    asSaved(raw)
  );
  // Short fields are not touched.
  assert.equal(
    validateKitEdit(kit, { target: 'power:p', field: 'summary' }, '[b]a[/b]'),
    '[b]a[/b]'
  );
});

test('reimportação: comparar com o documento não normaliza', () => {
  const edit = {
    target: 'power:p',
    field: 'description',
    value: '[b]a[/b]',
  };
  assert.equal(matchesDocument(kit, edit), true);
  assert.equal(matchesDocument(kit, { ...edit, value: '**a**' }), false);
});

test('edição 1: só as descrições, em qualquer nível', () => {
  const at = new Date(0);
  const body = {
    name: '[b]x[/b]',
    description: '[b]x[/b]',
    at,
    archetypes: [{ features: [{ description: '[i]y[/i]' }] }],
    candidate: null,
  };
  assert.deepEqual(normalizeClassBody(body), {
    name: '[b]x[/b]',
    description: '**x**',
    at,
    archetypes: [{ features: [{ description: '*y*' }] }],
    candidate: null,
  });
});

test('cópia para o post', () => {
  assert.equal(
    abilityPost({
      name: 'Golpe',
      head: 'Ação, 2 PC',
      summary: 'Resumo',
      description: '**PV** [[tabela:0]]',
      tables: [{ head: ['a'], rows: [['1']] }],
    }),
    '[b]Golpe[/b] (Ação, 2 PC)\n\nResumo\n\n[b]PV[/b]\n\n' +
      '[table]\n[tr][th]a[/th][/tr]\n[tr][td]1[/td][/tr]\n[/table]'
  );
  // No description: the summary still goes, before the tables.
  assert.equal(
    abilityPost({
      name: 'Golpe',
      summary: 'Resumo',
      tables: [{ head: ['a'], rows: [['1']] }],
    }),
    '[b]Golpe[/b]\n\nResumo\n\n' +
      '[table]\n[tr][th]a[/th][/tr]\n[tr][td]1[/td][/tr]\n[/table]'
  );
  assert.equal(
    abilityPost({ name: 'Golpe', fallback: 'x' }),
    '[b]Golpe[/b]\n\nx'
  );
  assert.equal(
    spellPost({
      name: 'Luz',
      circle: 1,
      schools: ['Evocação'],
      mpCost: 2,
      range: '9 m',
      description: '- a',
    }),
    '[b]Luz[/b] (1º círculo, Evocação, 2 MP)\n\n[b]Alcance:[/b] 9 m\n\n' +
      '[list]\n[*]a\n[/list]'
  );
});

test('escolas no formulário do grimório', () => {
  assert.deepEqual(withSchools({ school: 'Evocação' }), {
    school: 'Evocação',
    schools: ['Evocação'],
  });
  assert.deepEqual(withSchools({ school: 'A', schools: ['B'] }).schools, ['B']);
  assert.deepEqual(clearedSchool({ schools: [] }, { school: 'A' }), {
    school: '',
  });
  assert.deepEqual(clearedSchool({}, { school: 'A' }), {});
  assert.deepEqual(clearedSchool({ schools: ['B'] }, { school: 'A' }), {});
});
