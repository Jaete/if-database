/**
 * Nomes de talento de classe: nunca um rótulo de campo.
 *
 * Roda com `npm run test:talents`. Usa as páginas reais do fórum salvas em
 * __tests__/fixtures/talents, sem banco.
 *
 * Regressão: talentos importados com o nome "Pré-requisitos" ou "Benefícios".
 * No Atirador o nome em negrito ficava sem corpo e o rótulo "Pré-requisitos:"
 * tomava o lugar; no Mago do Tempo o nome estava em itálico ("<i>Acelerar</i>*").
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  boldItalicTalentNames,
  parseClassTopic,
} from '../services/classTopic.service';

const FIELD_LABEL =
  /^(pr[eé]-?requisitos?|benef[ií]cios?|normal|especial|descri[cç][aã]o)$/i;

const load = (file: string) =>
  fs.readFileSync(path.join(__dirname, 'fixtures/talents', file), 'utf8');

let failed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}\n    ${(error as Error).message}`);
    failed++;
  }
}

const atirador = parseClassTopic(load('atirador.html'), 'x').talents ?? [];
const tempo = parseClassTopic(load('mago-do-tempo.html'), 'x').talents ?? [];

console.log('\nNomes de talento');

test('atirador: nenhum nome é rótulo de campo', () => {
  assert.equal(atirador.filter((t) => FIELD_LABEL.test(t.name)).length, 0);
  assert.equal(atirador.length, 28);
});

test('atirador: nomes reais recuperados', () => {
  const names = atirador.map((t) => t.name);
  for (const n of [
    'Treinamento de Curta Distância',
    'Talento de Combate',
    'Gun Kata',
    'Big Iron On The Hip',
  ])
    assert.ok(names.includes(n), n);
});

test('mago do tempo: nomes em itálico viram talentos', () => {
  assert.equal(tempo.filter((t) => FIELD_LABEL.test(t.name)).length, 0);
  assert.equal(tempo.length, 50);
  const names = tempo.map((t) => t.name);
  for (const n of ['Acelerar', 'Toque Envelhecedor', 'Magia Potencializada'])
    assert.ok(names.includes(n), n);
});

test('descrição não começa com travessão solto', () => {
  for (const t of [...atirador, ...tempo])
    assert.ok(!/^[—–-]/.test(t.description ?? ''), t.name);
});

test('itálico no meio de prosa não vira nome', () => {
  const html =
    'a <i>destruir</i>.<br />b <i>Nome</i><br /><strong>Pré-requisitos:</strong> x';
  assert.equal(
    boldItalicTalentNames(html),
    'a <i>destruir</i>.<br />b <strong>Nome</strong><br /><strong>Pré-requisitos:</strong> x'
  );
});

if (failed) process.exit(1);
console.log('\nOK');
