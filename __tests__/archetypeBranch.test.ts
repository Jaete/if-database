/**
 * Vaga "Habilidade de Arquétipo ou Talento": detector, progressão com o ramo
 * gravado, proteção do dançarino e saneamento. Sem banco: `npm run test:branch`.
 */
import assert from 'node:assert/strict';
import type { IClassLevel } from '../db/classes/class.d';
import {
  archetypeBranchOf,
  archetypeBranchesOf,
  talentSlotsOf,
} from '../services/talentSlots';
import {
  archetypeProgressOf,
  stripDerivedArchetype,
} from '../services/classArchetypes.service';
import { sanitizeArchetypeBranches } from '../services/playerSheetLinks.service';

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

type Grant = NonNullable<IClassLevel['grants']>[number];
const grant = (...names: string[]) =>
  ({ options: names.map((name) => ({ name })) }) as unknown as Grant;
const row = (
  level: number,
  grants: Grant[],
  abilityScoreIncrease?: string
): IClassLevel =>
  ({ level, grants, abilityScoreIncrease }) as unknown as IClassLevel;

test('detector: arquétipo ou talento, escopo geral', () => {
  assert.deepEqual(
    archetypeBranchOf(grant('Habilidade de Arquétipo', 'Talento')),
    {
      talentScope: 'any',
    }
  );
});

test('detector: "Talento do ladrão" é escopo da classe', () => {
  assert.deepEqual(
    archetypeBranchOf(grant('habilidade do arquétipo', 'Talento do ladrão')),
    { talentScope: 'class' }
  );
});

test('detector: casos que não são ramo', () => {
  assert.equal(archetypeBranchOf(grant('Talento de Ladrão', 'Evasão')), null);
  assert.equal(archetypeBranchOf(grant('+2 em um atributo', 'Talento')), null);
  assert.equal(archetypeBranchOf(grant('Habilidade de Arquétipo')), null);
  assert.equal(
    archetypeBranchOf(
      grant('Habilidade de Arquétipo', 'Talento', 'Fôlego Extra')
    ),
    null
  );
});

const levels = [
  row(3, [grant('Arquétipo')]),
  row(3, [grant('Habilidade de Arquétipo')]),
  row(5, [grant('Habilidade de Arquétipo', 'Talento')]),
  row(15, [grant('Habilidade de Arquétipo', 'Talento')]),
];

test('archetypeBranchesOf lista os níveis', () => {
  assert.deepEqual(archetypeBranchesOf(levels), [
    { level: 5, scope: 'any' },
    { level: 15, scope: 'any' },
  ]);
  assert.deepEqual(talentSlotsOf({ levels }).branch, [
    { level: 5, scope: 'any' },
    { level: 15, scope: 'any' },
  ]);
});

test('progresso: sem registro não abre nada', () => {
  const p = archetypeProgressOf(levels, 16);
  assert.equal(p.fixedSlots, 1);
  assert.equal(p.featureSlots, 1);
  assert.deepEqual(p.branchLevels, [
    { level: 5, use: undefined },
    { level: 15, use: undefined },
  ]);
});

test("progresso: 'archetype' soma 1 e 'talent' soma 0", () => {
  const p = archetypeProgressOf(levels, 16, [
    { level: 5, use: 'archetype' },
    { level: 15, use: 'talent' },
  ]);
  assert.equal(p.featureSlots, 2);
  assert.equal(p.fixedSlots, 1);
  assert.deepEqual(p.branchLevels, [
    { level: 5, use: 'archetype' },
    { level: 15, use: 'talent' },
  ]);
});

test('progresso: registro acima do nível é ignorado', () => {
  const p = archetypeProgressOf(levels, 10, [{ level: 15, use: 'archetype' }]);
  assert.equal(p.featureSlots, 1);
  assert.deepEqual(p.branchLevels, [{ level: 5, use: undefined }]);
});

test('generalLevels: coluna sem "atributo" não vira marco (dançarino)', () => {
  const dancer = [
    row(19, [], 'Habildiade de arquétipo ou talento'),
    row(4, [], '+2 em um atributo ou Talento'),
  ];
  assert.deepEqual(talentSlotsOf({ levels: dancer }).general, [4]);
});

test('sanitizeArchetypeBranches', () => {
  assert.deepEqual(
    sanitizeArchetypeBranches([
      { level: 15, use: 'talent' },
      { level: 5, use: 'archetype' },
      { level: 5, use: 'talent' },
      { level: 0, use: 'talent' },
      { level: 99, use: 'talent' },
      { level: 7, use: 'attribute' },
      null,
    ]),
    [
      { level: 5, use: 'talent' },
      { level: 15, use: 'talent' },
    ]
  );
  assert.deepEqual(sanitizeArchetypeBranches('x'), []);
});

test('stripDerivedArchetype remove os derivados novos', () => {
  assert.deepEqual(
    stripDerivedArchetype({
      slug: 'a',
      features: ['x'],
      name: 'A',
      pickLevel: 3,
      featureSlots: 2,
      fixedSlots: 1,
      branchLevels: [],
    }),
    { slug: 'a', features: ['x'] }
  );
});

if (failed > 0) {
  console.error(`\n${failed} teste(s) falharam`);
  process.exit(1);
}
console.log('\nTudo certo.');
