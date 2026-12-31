/** `npx tsx __tests__/gameTextConvert.test.ts` */
import assert from 'node:assert/strict';
import { noteTextOf } from '../lib/classDoc/parse';
import { sectionsOf } from '../lib/classDoc/lines';
import {
  collapse,
  convertRules,
  missingWords,
  noteUpdates,
  splitFlatTable,
  TITLES,
} from '../lib/gameText/convert';
import { parse } from '../lib/gameText/parse';

let passed = 0;
function test(name: string, run: () => void) {
  run();
  passed += 1;
  console.log(`ok ${name}`);
}

const noteOf = (markdown: string) =>
  noteTextOf(sectionsOf(markdown.split('\n'))[0].blocks[0]);

test('títulos viram ##, sem trocar palavras', () => {
  const value = 'CORPO E ENERGIA\nTexto de PV.\n\nTÉCNICAS MARCIAIS\nOutro.';
  const out = convertRules(value);
  assert.equal(
    out.value,
    '## Corpo e energia\nTexto de PV.\n\n## Técnicas marciais\nOutro.'
  );
  assert.deepEqual(missingWords(value, out.value), []);
  assert.deepEqual(missingWords(out.value, value), []);
  for (const [upper, title] of Object.entries(TITLES)) {
    assert.equal(title.toLocaleUpperCase('pt-BR'), upper);
  }
});

test('maiúsculas fora da lista ficam e são relatadas', () => {
  const out = convertRules('OUTRA COISA\nTexto.');
  assert.equal(out.value, 'OUTRA COISA\nTexto.');
  assert.deepEqual(out.unsettled, ['OUTRA COISA']);
});

const MANA = [
  'Antes.',
  '0: Nível mínimo 1; MP padrão 0; Total 24.',
  '1: Nível mínimo 1; MP padrão 3; Total 30.',
  'Total: Nível mínimo —; MP padrão —; Total 207.',
  'Depois.',
].join('\n\n');

test('linhas de mana viram uma tabela, com a linha Total', () => {
  const out = convertRules(MANA);
  const table = parse(out.value).find((b) => b.type === 'table');
  assert.ok(table && table.type === 'table');
  assert.deepEqual(
    table.head.map((c) => c[0].text),
    ['Círculo', 'Nível mínimo', 'MP padrão', 'Total']
  );
  assert.deepEqual(
    table.rows.map((r) => r.map((c) => c[0].text)),
    [
      ['0', '1', '0', '24'],
      ['1', '1', '3', '30'],
      ['Total', '—', '—', '207'],
    ]
  );
  assert.ok(out.value.startsWith('Antes.\n\n### Custo de Mana por círculo'));
  assert.ok(out.value.endsWith('\n\nDepois.'));
});

test('rodar de novo não muda nada', () => {
  const once = convertRules(`CONJURAÇÃO\nTexto.\n\n${MANA}`).value;
  const twice = convertRules(once);
  assert.equal(twice.value, once);
  assert.equal(twice.titles.length, 0);
  assert.equal(twice.mana, null);
});

test('tabela achatada volta pelas colunas, com células vazias', () => {
  const table = '| A | B |\n|---|---:|\n| 1 |  |\n|  | 2 |';
  assert.equal(
    splitFlatTable(collapse(table)),
    '| A | B |\n|---|---:|\n| 1 | |\n| | 2 |'
  );
  assert.equal(splitFlatTable('| A | B | |---|---| | 1 | a | b |'), null);
  assert.equal(splitFlatTable('texto | solto'), null);
});

test('importador mantém as linhas de tabela e de lista', () => {
  assert.equal(
    noteOf('| **A** | B |\n|---|---|\n| 1 | 2 |'),
    '| A | B |\n|---|---|\n| 1 | 2 |'
  );
  assert.equal(
    noteOf('- um - ainda um\n  - [ ] dois\n- três'),
    '- um - ainda um\n  - [ ] dois\n- três'
  );
  assert.equal(noteOf('1. um\ncontinua\n2. dois'), '1. um continua\n2. dois');
  assert.equal(
    noteOf('Uma frase\nem duas linhas.'),
    'Uma frase em duas linhas.'
  );
});

test('notas são gravadas em kit e kitBase, só onde o texto confere', () => {
  const fixes = [{ index: 0, text: '- a\n- b' }];
  const notes = (text: string) => ({ notes: [{ text }] });
  assert.deepEqual(noteUpdates({ kit: notes('- a - b') }, fixes), {
    'kit.notes.0.text': '- a\n- b',
  });
  assert.deepEqual(
    noteUpdates({ kit: notes('- a - b'), kitBase: notes('- a - b') }, fixes),
    { 'kit.notes.0.text': '- a\n- b', 'kitBase.notes.0.text': '- a\n- b' }
  );
  assert.deepEqual(noteUpdates({ kit: notes('- a\n- b') }, fixes), {});
  assert.equal(noteUpdates({ kit: notes('outra') }, fixes), null);
});

console.log(`${passed} testes`);
