/**
 * Nível de classe exigido no pré-requisito do talento. Puro, sem banco:
 * `npm run test:talents`. As frases são as reais dos tópicos do fórum.
 */
import assert from 'node:assert/strict';
import { classTalentOptions } from '../services/talentCatalog';
import {
  classNameVariants,
  optionRequiredLevel,
  talentRequiredLevel,
  talentRequirementText,
} from '../lib/talentRequirement';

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

const lvl = (description: string, cls = 'Atirador', extra = {}) =>
  talentRequiredLevel({ description, ...extra }, cls);

test('"Pré-requisitos: Atirador 4" na descrição', () => {
  assert.equal(lvl('Pré-requisitos: Atirador 4\nBenefício: ...'), 4);
  assert.equal(lvl('Pré-requisito: Atirador 10'), 10);
});
test('com outros pré-requisitos junto', () => {
  assert.equal(
    lvl(
      'Pré-requisitos: Atirador 12, talento de artilharia Passo do X, e habilidade de classe Y'
    ),
    12
  );
  assert.equal(lvl('Pré-requisitos: habilidade de classe Fé, Atirador 8'), 8);
  assert.equal(
    lvl('Pré-requisitos: Clérigo 4, habilidade de classe Fé.', 'Clérigo'),
    4
  );
});
test('variações de escrita', () => {
  assert.equal(lvl('Pré-requisitos: Atirador nível 4'), 4);
  assert.equal(lvl('Pré-requisitos: nível 4 de Atirador'), 4);
  assert.equal(lvl('Pré-requisitos: 4º nível de Atirador'), 4);
  assert.equal(
    lvl(
      'Pré-requisitos: Geomante 8º nível, habilidade de classe Geomancia',
      'Geomante'
    ),
    8
  );
  assert.equal(
    lvl(
      'Pré-requisito: Cavaleiro das Trevas 8, característica X',
      'Cavaleiro das Trevas'
    ),
    8
  );
});
test('sem nível: nada a esconder', () => {
  assert.equal(lvl('Pré-requisitos: —'), 0);
  assert.equal(lvl('Pré-requisito: talento Saque Rápido'), 0);
  assert.equal(
    lvl(
      'Pré-requisitos: Nível de Conjurador 2; deve ser escolhido no 2º nível.',
      'Mago do Tempo'
    ),
    0
  );
  assert.equal(lvl('Você ignora os pré-requisitos. Atirador 9 é citado.'), 0);
  assert.equal(
    talentRequirementText({ description: 'Pré-requisitos: —' }),
    undefined
  );
});
test('outra classe não conta', () => {
  assert.equal(lvl('Pré-requisitos: Atirador 4', 'Clérigo'), 0);
});
test('apelido da classe (Ladrão escreve "Ladino 8")', () => {
  assert.equal(
    talentRequiredLevel({ description: 'Pré-requisito: Ladino 8)' }, [
      'Ladrão',
      'Ladino',
    ]),
    8
  );
});
test('pré-requisito entre parênteses no meio do texto', () => {
  assert.equal(
    talentRequiredLevel(
      { description: 'Texto. (Pré-requisito: Ladino 8) Benefício: x' },
      classNameVariants('Ladrão')
    ),
    8
  );
});
test('o campo gravado vence; requirement antigo continua valendo', () => {
  assert.equal(lvl('Pré-requisitos: Atirador 4', 'Atirador', { level: 6 }), 6);
  assert.equal(
    talentRequiredLevel(
      { requirement: 'Necromante 8, Toque de Dano' },
      'Necromante'
    ),
    8
  );
  assert.equal(
    talentRequiredLevel({ requirement: 'nível 8 de druida' }, 'Druida'),
    8
  );
});
test('classTalentOptions expõe o requisito e o nível', () => {
  const [a, b] = classTalentOptions({
    slug: 'atirador',
    name: 'Atirador',
    talents: [
      { name: 'A', description: 'Pré-requisitos: Atirador 4\nBenefício: x' },
      { name: 'B', description: 'Pré-requisitos: —' },
    ],
  });
  assert.equal(a.prerequisites, 'Atirador 4');
  assert.equal(optionRequiredLevel(a, 'Atirador'), 4);
  assert.equal(b.prerequisites, undefined);
  assert.equal(optionRequiredLevel(b, 'Atirador'), 0);
});

test('Dançarino: "Dançarina 6" vira nível 6 pelo apelido', () => {
  const names = classNameVariants('Dançarino');
  assert.deepEqual(names, ['Dançarino', 'Dançarina']);
  assert.equal(
    talentRequiredLevel({ requirement: 'Dançarina 6, Dança Mística' }, names),
    6
  );
  assert.equal(talentRequiredLevel({ requirement: 'Dançarino 4' }, names), 4);
});

if (failed) process.exit(1);
