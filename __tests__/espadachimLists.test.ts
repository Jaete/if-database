/**
 * Listas do espadachim (técnicas com nível, transes, talentos do Duelista):
 * `npm run test:catalogs`. Puro, sem banco. Os textos são os de
 * scripts/curateEspadachim.ts.
 */
import assert from 'node:assert/strict';
import { parsePickSchedule } from '../lib/catalogPicks';
import { buildKnownTalentNames, talentLockReasons } from '../lib/talentLock';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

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

const known = buildKnownTalentNames([
  'Incentivar',
  'Sinergia de Batalha',
  'Reforçar',
  'Segundo Fôlego',
]);
const names = classNameVariants('Espadachim', []);
const lock = (requirement: string, level: number, owned: string[] = []) =>
  talentLockReasons(
    {
      name: '(teste)',
      prerequisites: requirement,
      requiredLevel: talentRequiredLevel({ requirement }, names),
    },
    { level, className: 'Espadachim', known, owned }
  );

console.log('\nListas do espadachim');

test('"Espadachim 8" trava no nível 7 e libera no 8', () => {
  assert.deepEqual(lock('Espadachim 8', 7), ['Espadachim 8']);
  assert.deepEqual(lock('Espadachim 8', 8), []);
});

test('"8º nível" sozinho NÃO trava (por isso o formato é o nome da classe)', () => {
  assert.deepEqual(lock('8º nível', 2), []);
});

test('transes: 3, 6, 9, 12, 15 e 18', () => {
  assert.deepEqual(
    parsePickSchedule(
      'No 3º nível, a mestre da espada escolhe um dos transes deste arquétipo. Escolhe outros transes nos níveis 6, 9, 12, 15 e 18. Só pode usar um tipo de transe por vez.'
    ),
    [3, 6, 9, 12, 15, 18]
  );
});

test('talentos do Duelista: 5, 7, …, 19', () => {
  assert.deepEqual(
    parsePickSchedule(
      'A partir do 5º nível, o duelista ganha 1 talento de duelista, escolhido de qualquer árvore desta lista. A cada 2 níveis de espadachim após o 5º, ganha mais 1 talento. Nenhum talento pode ser selecionado mais de uma vez.'
    ),
    [5, 7, 9, 11, 13, 15, 17, 19]
  );
});

test('pré-requisito do Duelista: nome trava, "ativa" só informa', () => {
  assert.equal(lock('Incentivar, Sinergia de Batalha ativa', 20).length, 1);
  assert.deepEqual(
    lock('Incentivar, Sinergia de Batalha ativa', 20, ['Incentivar']),
    []
  );
  assert.equal(lock('Reforçar, Segundo Fôlego', 20, ['Reforçar']).length, 1);
});

console.log(`\n${passed} teste(s) ok.`);
