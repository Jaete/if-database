/**
 * Listas e talentos do monge (cronograma dos punhos-habilidade, estilos
 * marciais, cabeçalho dos talentos, marcas de negrito): `npm run test:catalogs`.
 * Puro, sem banco; as funções são as de scripts/curateMonge.ts.
 */
import assert from 'node:assert/strict';
import {
  cleanText,
  fistPickLevels,
  parseFists,
  parseStyles,
  splitTalentHead,
} from '../scripts/curateMonge';
import { describeSchedule } from '../lib/catalogPicks';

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

console.log('\nListas do monge');

test('punhos-habilidade: 3 no 3º nível, depois o aumento da tabela', () => {
  const levels = fistPickLevels();
  assert.equal(levels.length, 9);
  assert.equal(
    describeSchedule({ pickLevels: levels }),
    '3×3, 5, 8, 11, 14, 17, 20'
  );
});

test('cabeçalho de talento: requisito, sem requisito, recurso e técnica', () => {
  assert.deepEqual(splitTalentHead('– Requisito: Monge 4\nGire.'), {
    requirement: 'Monge 4',
    description: 'Gire.',
  });
  assert.deepEqual(splitTalentHead('– (—)\nVocê recebe +1.'), {
    description: 'Você recebe +1.',
  });
  assert.deepEqual(
    splitTalentHead(
      '– Requer o recurso de classe Relâmpago Engraxado.\nChute.'
    ),
    {
      requirement: 'recurso de classe Relâmpago Engraxado',
      description: 'Chute.',
    }
  );
  assert.deepEqual(
    splitTalentHead('– Técnica de blitz Purificação. Você canaliza.'),
    {
      requirement: 'técnica de blitz Purificação',
      description: 'Você canaliza.',
    }
  );
  assert.deepEqual(splitTalentHead('– Você pode cair.'), {
    description: 'Você pode cair.',
  });
  assert.equal(splitTalentHead('Já curado.'), null);
});

test('marcas de negrito saem sem colar palavras', () => {
  assert.equal(
    cleanText('o estado \u0000BPesado\u0000C nos alvos'),
    'o estado Pesado nos alvos'
  );
  assert.equal(cleanText('em 4\u0000Bou mais\u0000C,'), 'em 4 ou mais,');
  assert.equal(cleanText('golpes deKi'), 'golpes de Ki');
});

test('estilos marciais: graus em ordem, Dragão exige um Mestre', () => {
  const items = parseStyles(
    [
      'Estilo Marcial do Macaco: Incapacitar.',
      '',
      'Novato: A.',
      '',
      'Perito: B.',
      '',
      'Mestre: C.',
      '',
      'Estilo Marcial do Dragão: Saltar.',
      '',
      'Novato: D.',
    ].join('\n')
  );
  assert.deepEqual(
    items.map((i) => i.name),
    ['Macaco Novato', 'Macaco Perito', 'Macaco Mestre', 'Dragão Novato']
  );
  assert.equal(items[1].requirement, 'Macaco Novato');
  assert.equal(items[2].requirement, 'Macaco Perito');
  assert.equal(items[0].description, 'Incapacitar.\n\nA.');
  assert.match(
    items[3].requirement ?? '',
    /^Macaco Mestre, .* ou Tigre Mestre$/
  );
});

test('punhos: cada bloco "Habilidade de Punho:" vira um item, requisito à parte', () => {
  const fists = parseFists(
    'Intro.\n\nHabilidade de Punho: Punho Elemental (Básica)\n\nAlvo: x\nTexto 1.\n\nHabilidade de Punho: Punho Elemental (Mestre)\nPré-requisitos: 2 habilidades\n\nAlvo: y\nTexto 2.'
  );
  assert.equal(fists.intro, 'Intro.');
  assert.equal(fists.items.length, 2);
  assert.equal(fists.items[1].requirement, '2 habilidades');
  assert.ok(!fists.items[1].description?.includes('Pré-requisitos'));
});

console.log(`\n${passed} passaram.`);
