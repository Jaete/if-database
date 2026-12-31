/**
 * The terms explained in a tooltip, pure: `npx tsx __tests__/glossary.test.ts`.
 * Made-up texts only; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import { splitGlossary } from '../lib/glossary';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.log(`FAIL  ${name}`);
    console.log(error);
    process.exitCode = 1;
  }
};

const found = (text: string, seen?: Set<string>) =>
  splitGlossary(text, seen)
    .filter((p) => p.meaning)
    .map((p) => p.text);

test('whole words, punctuation around them', () => {
  assert.deepEqual(found('2 MP (CD 15), +MOD CON; PV/PC.'), [
    'MP',
    'CD',
    'MOD',
    'CON',
    'PV',
    'PC',
  ]);
  assert.deepEqual(found('PVs, xPV, CA2, F02, ID, II, IV'), []);
});

test('case sensitive', () => {
  assert.deepEqual(found('con car for des int sab mod pv Car'), []);
  assert.deepEqual(found('Para o PARA e o DESTINO'), []);
});

test('a line in capitals is not read as attributes', () => {
  assert.deepEqual(found('SE FOR CRÍTICO, DANO CON BÔNUS'), []);
  assert.deepEqual(found('use FOR ou DES'), ['FOR', 'DES']);
  assert.deepEqual(found('FOR DES CON'), ['FOR', 'DES', 'CON']);
  assert.deepEqual(found('FOR'), ['FOR']);
});

test('levels and circles', () => {
  assert.deepEqual(
    splitGlossary('N3 N20 N21 C0 C1+ C0–3 C10')
      .filter((p) => p.meaning)
      .map((p) => [p.text, p.meaning]),
    [
      ['N3', 'Nível 3'],
      ['N20', 'Nível 20'],
      ['C0', 'Círculo 0 (truques)'],
      ['C1+', '1º círculo de magia ou superior'],
      ['C0–3', 'Círculos 0 a 3 de magia'],
    ]
  );
});

test('Prof., máx. and the written term', () => {
  assert.deepEqual(found('8 + Prof. + Prof; Proficiência'), ['Prof.', 'Prof']);
  assert.deepEqual(found('máx(4, x), máx. 2, mín. 1, máximo'), [
    'máx',
    'máx.',
    'mín.',
  ]);
  assert.deepEqual(found('sua Capacidade de Invocação (CI)'), [
    'Capacidade de Invocação',
    'CI',
  ]);
});

test('once per block, and nothing is lost', () => {
  const seen = new Set<string>();
  assert.deepEqual(found('PV e PV', seen), ['PV']);
  assert.deepEqual(found('PV e MP', seen), ['MP']);
  const text = 'Gaste 2 MP, ganhe PV (N3).';
  assert.equal(
    splitGlossary(text)
      .map((p) => p.text)
      .join(''),
    text
  );
  assert.deepEqual(splitGlossary(''), [{ text: '' }]);
});

console.log(`\n${passed} passed`);
