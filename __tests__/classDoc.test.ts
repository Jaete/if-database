/**
 * Class document importer, pure rules: `npm run test:class-doc`. The fixture
 * is a made-up class; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildClassDoc,
  diffPaths,
  parseCosts,
  typeFromText,
  type IClassOverlay,
} from '../lib/classDoc';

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

const FIXTURES = path.join(__dirname, 'fixtures', 'classDoc');
const load = (file: string) =>
  fs.readFileSync(path.join(FIXTURES, file), 'utf8');
const DOC = load('valido.md');
const OVERLAY = JSON.parse(load('valido.overlay.json')) as IClassOverlay;

const edit = (from: string, to: string) => {
  assert.ok(DOC.includes(from), `fixture does not contain ${from}`);
  return DOC.replace(from, to);
};
const messages = (text: string, overlay = OVERLAY) =>
  buildClassDoc(text, overlay)
    .issues.map((i) => `${i.where}: ${i.message}`)
    .join('\n');

const result = buildClassDoc(DOC, OVERLAY);
const kit = result.kit!;
const power = (ref: string) => kit.powers.find((p) => p.ref === ref)!;

test('valid document: no issues', () => {
  assert.deepEqual(result.issues, []);
});

test('unsettled values are pending, never zero or empty', () => {
  const first = kit.progression[0];
  assert.equal(first.status, 'pending');
  assert.equal(first.baseAbilities, 'Base a conferir');
  assert.equal(kit.progression[1].baseAbilities, undefined);
  assert.equal(kit.progression[1].abilityScorePoints, 2);
  assert.ok(result.pendings.some((p) => p.text.includes('Proficiências')));
  assert.ok(result.pendings.some((p) => p.target === 'P11'));
});

test('summary-only text is flagged and kept literal', () => {
  assert.equal(power('P10').description, 'prende um fio.');
  assert.equal(power('P10').status, 'pending');
});

test('tables, shared rule and costs', () => {
  assert.equal(power('P11').description.endsWith('[[tabela:0]]'), true);
  assert.deepEqual(power('P11').tables?.[0].head, ['Fio', 'Efeito']);
  assert.equal(power('P12').origin, 'shared');
  assert.deepEqual(parseCosts('—'), []);
  assert.deepEqual(parseCosts('2 PC + 3 marcas'), [
    { text: '2 PC', resource: 'pc', amount: 2 },
    { text: '3 marcas', resource: 'marcas', amount: 3 },
  ]);
  assert.deepEqual(parseCosts('CA'), [{ text: 'CA', resource: 'ca' }]);
  assert.deepEqual(parseCosts('Depósito dobrado'), [
    { text: 'Depósito dobrado' },
  ]);
});

test('action type only from the opening of the text', () => {
  assert.equal(typeFromText('Requer X. Reação, 1 PL.'), 'Reação');
  assert.equal(typeFromText('Amplia X: Ação Bônus.'), undefined);
  assert.equal(power('P22').type, 'Reação');
  assert.ok(power('P22').pending.length);
});

test('requirements, upgrades and limits', () => {
  assert.deepEqual(power('P22').requires, [
    { kind: 'archetype', id: 'bordador' },
    { kind: 'power', id: 'ponto-atras' },
  ]);
  assert.deepEqual(power('P22').improves, ['no-cego']);
  assert.deepEqual(power('P22').limits, [{ max: 1, per: 'combat' }]);
  assert.equal(kit.archetypes[0].requires[0].kind, 'race');
});

test('reserved slot, editorial review and missing P numbers', () => {
  assert.equal(kit.archetypes[1].status, 'reserved');
  assert.deepEqual(
    result.review.map((r) => r.target),
    ['P11']
  );
  assert.ok(power('P11').description.includes('Confirmar'));
  assert.ok(result.pendings.some((p) => p.target === 'P21'));
});

test('a renamed power keeps its id', () => {
  const next = buildClassDoc(DOC.replaceAll('Mão Firme', 'Mão Leve'), OVERLAY, {
    previousIds: { P20: 'mao-firme' },
  });
  const renamed = next.kit!.powers.find((p) => p.ref === 'P20')!;
  assert.equal(renamed.name, 'Mão Leve');
  assert.equal(renamed.id, 'mao-firme');
});

test('unread lines fail the import', () => {
  assert.match(
    messages(`${DOC}\n## Apêndice\n\nSobrou.\n`),
    /Linha não lida: Sobrou/
  );
});

test('table and text names must agree', () => {
  assert.match(
    messages(edit('| 20 | Mão Firme |', '| 20 | Mão Fraca |')),
    /difere do texto/
  );
  assert.match(
    messages(edit('| 6 | Ponto Atrás |', '| 6 | Ponto Adiante |')),
    /não tem texto/
  );
});

test('the overlay must quote the document', () => {
  const overlay: IClassOverlay = {
    ...OVERLAY,
    pendings: [{ target: 'P11', text: 'x', quote: 'frase inventada' }],
  };
  assert.match(messages(DOC, overlay), /não existe no documento/);
});

test('counts and requirements are mandatory', () => {
  const counts = { ...OVERLAY, expected: { levels: 20 } };
  assert.match(messages(DOC, counts), /levels: esperado 20, lido 2/);
  const bare = { ...OVERLAY, requirements: [] };
  assert.match(messages(DOC, bare), /Requisito sem estrutura/);
});

test('diffPaths points at what changed', () => {
  assert.deepEqual(diffPaths({ a: [{ b: 1 }] }, { a: [{ b: 2 }] }), ['a.0.b']);
  assert.deepEqual(diffPaths(kit, structuredClone(kit)), []);
});

console.log(`\n${passed} testes passaram.`);
