/**
 * Extração das dúvidas a partir do HTML do artifact (fixture pequena).
 * Sem banco: `npx tsx __tests__/questionExtract.test.ts`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  extractQuestions,
  makeKey,
} from '../scripts/extractQuestionsFromArtifact';

const html = readFileSync(
  path.join(__dirname, 'fixtures/questions/mini-artifact.html'),
  'utf8'
);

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

const byTitle = (data: ReturnType<typeof extractQuestions>, title: string) => {
  const q = data.questions.find((x) => x.title === title);
  assert.ok(q, `missing ${title}`);
  return q;
};

test('merge, ordering and counts', () => {
  const data = extractQuestions(html, { expect: 8 });
  assert.deepEqual(
    data.sections.map((s) => s.key),
    ['regras', 'cavaleiro', 'ladrao', 'magobranco']
  );
  assert.deepEqual(
    data.sections.map((s) => s.order),
    [0, 1, 2, 3]
  );
  assert.equal(
    data.questions.filter((q) => q.sectionKey === 'ladrao').length,
    4
  );
});

test('band comes from LV after the merge, default noLevel, EXTRA kept', () => {
  const data = extractQuestions(html);
  assert.equal(byTitle(data, 'Degraus +2').band, 'upTo10');
  assert.equal(byTitle(data, 'Degraus +2').alsoAbove10, true);
  assert.equal(byTitle(data, 'Mentiroso Hábil').band, 'noLevel');
  assert.equal(byTitle(data, 'Aura da Obediência').band, 'above10');
  assert.equal(byTitle(data, 'Extra do ladrão').band, 'above10');
  assert.equal(byTitle(data, 'Extra do ladrão').alsoAbove10, true);
  assert.equal(byTitle(data, 'Caçador de Magos').band, 'upTo10');
});

test('kind, group, classSlug mapping', () => {
  const data = extractQuestions(html);
  assert.equal(byTitle(data, 'Limite de pilha').kind, 'decide');
  assert.equal(byTitle(data, 'Tabela de exemplo').kind, 'missingText');
  assert.equal(byTitle(data, 'Degraus +2').kind, 'verify');
  const sec = (k: string) => data.sections.find((s) => s.key === k);
  assert.equal(sec('regras')?.group, 'project');
  assert.equal(sec('regras')?.classSlug, null);
  assert.equal(sec('regras')?.subtitle, 'Adiadas.');
  assert.equal(sec('ladrao')?.group, 'narrator');
  assert.equal(sec('ladrao')?.classSlug, 'ladrao');
  assert.equal(sec('cavaleiro')?.classSlug, 'cavaleiro-das-trevas');
  assert.equal(sec('magobranco')?.classSlug, 'mago-branco');
});

test('table is carried over and body kept as HTML', () => {
  const data = extractQuestions(html);
  assert.deepEqual(byTitle(data, 'Tabela de exemplo').table, {
    head: ['A', 'B'],
    rows: [['1', '2']],
    note: 'Nota.',
  });
  assert.equal(byTitle(data, 'Degraus +2').bodyHtml, '<i>texto</i>');
  assert.equal(byTitle(data, 'Limite de pilha').table, undefined);
});

test('keys come from the title, not the position', () => {
  const data = extractQuestions(html);
  assert.equal(byTitle(data, 'Degraus +2').key, 'ladrao--degraus-2');
  assert.equal(
    byTitle(data, 'Caçador de Magos').key,
    'magobranco--cacador-de-magos'
  );
  const swapped = html.replace(
    /( \{ k: 'c', t: 'Degraus \+2'[^\n]*\n)( \{ k: 'f', t: 'Mentiroso Hábil'[^\n]*\n)/,
    '$2$1'
  );
  assert.notEqual(swapped, html);
  const other = extractQuestions(swapped);
  const keys = (d: typeof data) => d.questions.map((q) => q.key).sort();
  assert.deepEqual(keys(other), keys(data));
  const keyOf = (d: typeof data, t: string) => byTitle(d, t).key;
  assert.equal(keyOf(other, 'Degraus +2'), keyOf(data, 'Degraus +2'));
  assert.notEqual(
    byTitle(other, 'Degraus +2').order,
    byTitle(data, 'Degraus +2').order
  );
});

test('key is capped at 96 characters', () => {
  const key = makeKey('magotempo', `${'palavra '.repeat(30)}fim`);
  assert.ok(key.length <= 96);
  assert.ok(!key.endsWith('-'));
});

test('duplicate key throws', () => {
  const dup = html.replace("t: 'Mentiroso Hábil'", "t: 'Degraus  +2'");
  assert.throws(() => extractQuestions(dup), /Duplicate key/);
});

test('unknown class slug and wrong count throw', () => {
  const bad = html.replace(
    "id: 'ladrao', group: 'Narrador', title: 'Ladrão', items: [\n { k: 'c'",
    "id: 'inexistente', group: 'Narrador', title: 'Ladrão', items: [\n { k: 'c'"
  );
  assert.throws(() => extractQuestions(bad), /unknown class slug/);
  assert.throws(() => extractQuestions(html, { expect: 9 }), /Expected 9/);
});

if (failed) {
  console.error(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log('\nok');
