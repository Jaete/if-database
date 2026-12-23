/**
 * Hybrid heritage matrix: document parser, binding to races, lookup, checks
 * and importer warnings. Every name here is INVENTED: the real table is
 * confidential. No database: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import {
  checkMatrix,
  indexMatrix,
  matrixImportWarnings,
  type IMatrixRace,
} from '../lib/hybrid/matrix';
import {
  bindMatrix,
  coverageErrors,
  parseMatrixDoc,
} from '../lib/hybrid/matrixDoc';
import { effectiveRace } from '../services/raceDoc.service';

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

const trait = (name: string) => ({ name, description: name });

const races: IMatrixRace[] = [
  {
    slug: 'povo-teste',
    name: 'Povo Teste',
    creationGrants: 'fixa:Natureza=Faro Longo',
    traits: [trait('Faro Longo'), trait('Pele Dura')],
    subraces: [
      { slug: 'alfa', name: 'Alfa', traits: [trait('Planar')] },
      { slug: 'beta', name: 'Béta', traits: [] },
    ],
    evolutions: [
      { slug: 'ser-maior', name: 'Ser Maior', traits: [trait('Aura')] },
    ],
  },
  {
    slug: 'misto',
    name: 'Misto',
    choiceRules: [
      { kind: 'hybridHeritage', name: 'Regra', description: 'Regra' },
    ],
    traits: [trait('Fora da matriz')],
  },
];

const DOC = `
## 2. Legend

| ID | not a row table outside a family |
## 4. Matrix

### Povo Teste

| ID | Origem | Característica | Classe | Custo HH | Sangue Forte | Obs |
|---|---|---|---|---:|---|---|
| H901 | Compartilhada | Faro Longo | C | 1 | Sim | x |
| H902 | Compartilhada | Pele Dura | R | — | Não; anatômica | x |
| H903 | ALFA | Planar | S | 2 | Condicional | x |
| H904 | Evolução: SER MAIOR / SER MAIORA | Aura | R | — | Não | x |

## 5. Coverage

| Família | C | S | R | A | Total |
|---|---:|---:|---:|---:|---:|
| Povo Teste | 1 | 1 | 2 | 0 | 4 |
| **Total** | **1** | **1** | **2** | **0** | **4** |
`;

const doc = parseMatrixDoc(DOC);
const bound = bindMatrix(doc.rows, races, {
  rows: {
    H903: {
      requires: ['H901', 'asas'],
      flags: ['anatomy'],
      speed: { fly: 5 },
      onlySubraces: ['alfa'],
    },
  },
});

test('parses rows and the coverage table', () => {
  assert.deepEqual(doc.errors, []);
  assert.equal(doc.rows.length, 4);
  assert.deepEqual(
    doc.rows.map((r) => r.strong),
    ['yes', 'no', 'conditional', 'no']
  );
  assert.deepEqual(coverageErrors(doc), []);
});

test('flags a coverage mismatch and a cost that fights the class', () => {
  const short = parseMatrixDoc(DOC.replace(/\| H904.*\n/, ''));
  assert.ok(coverageErrors(short).length > 0);
  const wrong = parseMatrixDoc(DOC.replace('| S | 2 |', '| S | 1 |'));
  assert.equal(wrong.errors.length, 1);
});

test('binds origins to sub-race, evolution and grants', () => {
  assert.deepEqual(bound.errors, []);
  assert.deepEqual(
    bound.rows.map((r) => r.subrace),
    [undefined, undefined, 'alfa', 'evolucao:ser-maior']
  );
  assert.equal(bound.rows[0].grants, 'fixa:Natureza=Faro Longo');
  assert.deepEqual(bound.rows[2].requires, [
    { race: 'povo-teste', name: 'Faro Longo' },
    'asas',
  ]);
});

test('reports orphan rows and metadata that points nowhere', () => {
  const renamed = parseMatrixDoc(DOC.replace('Planar', 'Voar'));
  const out = bindMatrix(renamed.rows, races, {
    rows: { H999: {}, H901: { requires: ['H998'] } },
  });
  assert.equal(out.errors.length, 3);
});

test('looks a row up by race, sub-race and trait', () => {
  const find = indexMatrix(bound.rows);
  assert.equal(
    find({ race: 'povo-teste', subrace: 'alfa', name: 'Planar' })?.id,
    'H903'
  );
  assert.equal(find({ race: 'povo-teste', name: 'Planar' }), undefined);
});

test('check: orphans and unclassified, mixed races aside', () => {
  assert.deepEqual(checkMatrix(bound.rows, races), {
    orphans: [],
    unclassified: [],
  });
  const partial = checkMatrix(bound.rows.slice(1), races);
  assert.deepEqual(partial.unclassified, [
    { race: 'povo-teste', name: 'Faro Longo' },
  ]);
});

test('importer warns on renamed, removed and created traits', () => {
  const [before] = races;
  assert.deepEqual(matrixImportWarnings(bound.rows, before, before), []);
  const renamed = {
    ...before,
    subraces: [{ slug: 'alfa', name: 'Alfa', traits: [trait('Voar')] }],
  };
  const warnings = matrixImportWarnings(bound.rows, before, renamed);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((w) => w.includes('Planar (alfa)')));
  assert.ok(warnings.some((w) => w.includes('Voar (alfa)')));
  assert.deepEqual(matrixImportWarnings([], before, renamed), []);
});

test('a replacement keeps the choice rules the document lacks', () => {
  const data = { slug: 'misto', name: 'Misto' } as Parameters<
    typeof effectiveRace
  >[0];
  const rules = races[1].choiceRules;
  assert.deepEqual(
    effectiveRace(data, { choiceRules: rules }).choiceRules,
    rules
  );
  assert.equal(effectiveRace(data, {}).choiceRules, undefined);
});

test('a replacement never drops the rules of a point-based race', () => {
  type TData = Parameters<typeof effectiveRace>[0];
  type TStored = Parameters<typeof effectiveRace>[1];
  const rule = (description: string, points?: number) => ({
    kind: 'hybridHeritage' as const,
    name: 'Regra Inventada',
    description,
    ...(points ? { points } : {}),
  });
  const data = {
    slug: 'misto',
    name: 'Misto',
    history: 'Texto velho',
    speed: '3 passos',
    choiceRules: [rule('Regra velha')],
  } as TData;
  const stored: TStored = {
    managed: true,
    history: 'Texto novo',
    speed: 'Conforme a origem',
    choiceRules: [rule('Regra nova', 3)],
  };
  const next = effectiveRace(data, stored);
  assert.deepEqual(next.choiceRules, stored.choiceRules);
  assert.equal(next.history, 'Texto novo');
  assert.equal(next.speed, 'Conforme a origem');

  const unmanaged = effectiveRace(data, { ...stored, managed: false });
  assert.deepEqual(unmanaged.choiceRules, data.choiceRules);
  assert.equal(unmanaged.history, 'Texto velho');
});

console.log(`\n${passed} passed`);
