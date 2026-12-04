/**
 * Lista colada dentro de uma habilidade (Árvores de Talento, Arcanas
 * Cavalheirescas): `npm run test:catalogs`. Puro, sem banco.
 */
import assert from 'node:assert/strict';
import { splitInlineList } from '../lib/inlineCatalog';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

console.log('\nLista colada na habilidade');

test('pré-requisito logo abaixo do texto, sem linha em branco', () => {
  const r = splitInlineList(
    'Abertura.\n\nAlfa: Texto de alfa.\nPré-requisito: Beta\n\nBeta: Texto de beta.',
    ['Alfa', 'Beta']
  );
  assert.equal(r.intro, 'Abertura.');
  assert.deepEqual(r.items, [
    { name: 'Alfa', description: 'Texto de alfa.', requirement: 'Beta' },
    { name: 'Beta', description: 'Texto de beta.' },
  ]);
});

test('pré-requisitos depois de linha em branco, vários nomes', () => {
  const r = splitInlineList(
    'Alfa: Texto.\n\nPré-requisitos: Beta, Gama, Cavaleiro 6\n\nBeta: Outro.',
    ['Alfa', 'Beta']
  );
  assert.equal(r.items[0].description, 'Texto.');
  assert.equal(r.items[0].requirement, 'Beta, Gama, Cavaleiro 6');
});

test('pré-requisito com ponto final no fim', () => {
  const r = splitInlineList('Alfa: Texto.\n\nPré-requisitos: 12º nível.', [
    'Alfa',
  ]);
  assert.equal(r.items[0].requirement, '12º nível');
});

test('linha de Requisito de Arma sai da descrição', () => {
  const r = splitInlineList(
    'Alfa: Texto.\nRequisito de Arma: Qualquer arma.\nMais texto.',
    ['Alfa']
  );
  assert.equal(r.items[0].description, 'Texto.\nMais texto.');
});

test('pontuação no nome ("Quem é o Próximo?")', () => {
  const r = splitInlineList(
    'Até a Morte: Provoca.\n\nQuem é o Próximo?: Dano extra.\nPré-requisito: Até a Morte',
    ['Até a Morte', 'Quem é o Próximo?']
  );
  assert.equal(r.items[1].name, 'Quem é o Próximo?');
  assert.equal(r.items[1].description, 'Dano extra.');
  assert.equal(r.items[1].requirement, 'Até a Morte');
  assert.equal(r.items[0].requirement, undefined);
});

test('nome só conta no começo da linha; ausente vai para missing', () => {
  const r = splitInlineList('Alfa: usa o Beta: assim.', ['Alfa', 'Beta']);
  assert.equal(r.items.length, 1);
  assert.deepEqual(r.missing, ['Beta']);
});

console.log(`\n${passed} teste(s) passaram.`);
