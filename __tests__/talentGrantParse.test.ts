/**
 * Leitor de talentos concedidos: puro, sem banco. `npm run test:talentgrants`.
 * As frases são as reais dos tópicos do fórum.
 */
import assert from 'node:assert/strict';
import { parseTalentGrants } from '../lib/talentGrantParse';
import type { IGrantParseContext } from '../lib/talentGrantParse';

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

const classes = [
  { name: 'Cavaleiro', slug: 'cavaleiro' },
  { name: 'Guerreiros', slug: 'guerreiros' },
  { name: 'Ladrão', slug: 'ladrao' },
  { name: 'Bardo', slug: 'bardo' },
  { name: 'Dragoon', slug: 'dragoon' },
];
const read = (text: string, ctx: IGrantParseContext = {}) =>
  parseTalentGrants(text, { classes, ...ctx });

console.log('\nFixo');

test('recebe X como talento bônus', () => {
  const [g] = read('O cavaleiro recebe Provocar como talento bônus.').grants;
  assert.deepEqual(g.grant.target, { kind: 'named', names: ['Provocar'] });
  assert.equal(g.confidence, 'alta');
});

test('o nível depois do nome não entra no nome', () => {
  const r = parseTalentGrants(
    'O quebra-inimigos recebe Destruição Aprimorada no 3º nível como um talento bônus, mesmo que não atenda aos pré-requisitos normalmente.'
  );
  assert.deepEqual(r.grants[0]?.grant.target, {
    kind: 'named',
    names: ['Destruição Aprimorada'],
  });
});
test('recebe X e Y como talentos bônus (e a condição de arma)', () => {
  const [g] = read(
    'O Atirador recebe Saque Rápido e Guarda Rápida como talentos bônus, mas só funcionam para armas de fogo.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'named',
    names: ['Saque Rápido', 'Guarda Rápida'],
  });
  assert.match(g.grant.note ?? '', /armas de fogo/);
});

test('também recebe o talento X como bônus', () => {
  const [g] = read(
    'O necromante ganha +1 PV por nível de necromante, além dos bônus normais de Constituição. Também recebe o talento Sobrevivente como bônus.'
  ).grants;
  assert.deepEqual(g.grant.target, { kind: 'named', names: ['Sobrevivente'] });
});

test('aspas e condição de armadura', () => {
  const [a] = read(
    'O ladino ganha o talento "Mão Mortal" como um talento adicional, mesmo que não cumpra os pré-requisitos.'
  ).grants;
  assert.deepEqual(a.grant.target, { kind: 'named', names: ['Mão Mortal'] });
  assert.equal(a.grant.ignorePrerequisites, true);
  const [b] = read(
    'O espadachim ganha Mobilidade como um talento bônus quando estiver usando armadura leve ou nenhuma armadura.'
  ).grants;
  assert.match(b.grant.note ?? '', /armadura leve ou nenhuma armadura/);
});

test('ganha o talento X, mesmo sem cumprir (sem "como bônus"): média', () => {
  const [g] = read(
    'Você ganha o talento Aprimorar Derrubar, mesmo sem cumprir os pré-requisitos. Além disso, trata lanças como armas de derrubar.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'named',
    names: ['Aprimorar Derrubar'],
  });
  assert.equal(g.grant.ignorePrerequisites, true);
  assert.equal(g.confidence, 'media');
});

console.log('\nFixo com alternativa');

test('Se já o possui, pode escolher entre A ou B', () => {
  const [g] = read(
    'O arqueiro recebe Tiro Certeiro como talento bônus. Se já o possui, pode escolher entre Tiro Preciso ou Tiro Longo.'
  ).grants;
  assert.deepEqual(g.grant.fallback, {
    kind: 'oneOf',
    names: ['Tiro Preciso', 'Tiro Longo'],
  });
});

test('Caso já possua esse talento, pode escolher entre A ou B', () => {
  const [g] = read(
    'A maga branca recebe Conjuração em Combate como talento bônus. Caso já possua esse talento, pode escolher entre Conjuradora Agarrada ou Concentração Incomum como talento bônus.'
  ).grants;
  assert.equal(g.grant.fallback?.kind, 'oneOf');
});

test('pode escolher outro talento de combate', () => {
  const r = read(
    'No 5º nível, o Lançador Distante recebe o talento Arremessador como talento bônus. Se ele já possuir esse talento, pode escolher outro talento de combate em seu lugar.'
  );
  assert.equal(r.grants.length, 1);
  assert.deepEqual(r.grants[0].grant.fallback, {
    kind: 'category',
    category: 'combate',
  });
});

test('fallback por requires: desde que tenha Vigor como pré-requisito', () => {
  const [g] = read(
    'Ele recebe o talento Vigor como talento bônus.  Se já possuir esse talento, ele pode escolher outro talento para o qual possua os pré-requisitos, desde que esse talento tenha Vigor como pré-requisito.'
  ).grants;
  assert.deepEqual(g.grant.fallback, { kind: 'requires', name: 'Vigor' });
});

console.log('\nEscolha numa lista');

test('é tratado como se tivesse um dos seguintes talentos', () => {
  const [g] = read(
    'No 1º nível, o atirador é tratado como se tivesse um dos seguintes talentos: Mira Letal, Tiro Longo, Tiro à Queima-Roupa, Tiro Preciso, Saque Rápido, Recarga Rápida e Tiro Rápido, mesmo que não possua os pré-requisitos normais para tais talentos.'
  ).grants;
  assert.equal(g.grant.treatAs, true);
  assert.equal(g.grant.ignorePrerequisites, true);
  assert.deepEqual(g.grant.levels, [1]);
  assert.deepEqual(g.grant.target.kind === 'oneOf' && g.grant.target.names, [
    'Mira Letal',
    'Tiro Longo',
    'Tiro à Queima-Roupa',
    'Tiro Preciso',
    'Saque Rápido',
    'Recarga Rápida',
    'Tiro Rápido',
  ]);
});

test('um dos seguintes talentos como bônus: A, B ou C', () => {
  const [g] = read(
    'Você pode escolher este talento para ganhar um dos seguintes talentos como bônus: Bênção Maior, Carga Radiante, Recompensa da Graça, Recompensa da Vida, Bênção Suprema ou Palavra de Cura. Pode ser escolhido múltiplas vezes.'
  ).grants;
  assert.equal(g.grant.target.kind, 'oneOf');
  assert.equal(
    g.grant.target.kind === 'oneOf' && g.grant.target.names.length,
    6
  );
});

test('ou um talento da habilidade anterior (com travessões)', () => {
  const [g] = read(
    'Ele é tratado como se tivesse um dos seguintes talentos — ou um talento da habilidade anterior: Tiro Preciso Aprimorado, Tiro de Despedida ou Desarmar à Distância — mesmo sem cumprir os pré-requisitos normais.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'oneOf',
    names: [
      'Tiro Preciso Aprimorado',
      'Tiro de Despedida',
      'Desarmar à Distância',
    ],
    includeFrom: ['previous:1'],
  });
  assert.equal(g.grant.ignorePrerequisites, true);
});

test('das duas habilidades anteriores', () => {
  const [g] = read(
    'Ele recebe um dos seguintes talentos como talento bônus, ou um talento das duas habilidades anteriores: Atirador Mestre, Mira Precisa e Disparo em Movimento, mesmo que não possua os pré-requisitos normais para esse talento.'
  ).grants;
  assert.deepEqual(
    g.grant.target.kind === 'oneOf' && g.grant.target.includeFrom,
    ['previous:1', 'previous:2']
  );
});

test('nomes conhecidos protegem "A e B"', () => {
  const [g] = read(
    'O cavaleiro é tratado como se tivesse os talentos Criar Armas e Armaduras Mágicas e Artesão Mestre, sem precisar atender aos pré-requisitos.',
    { knownNames: ['Criar Armas e Armaduras Mágicas', 'Artesão Mestre'] }
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'named',
    names: ['Criar Armas e Armaduras Mágicas', 'Artesão Mestre'],
  });
});

console.log('\nCategoria');

test('um talento de combate bônus / adicional', () => {
  const [a] = read('O arqueiro recebe um talento de combate bônus.').grants;
  assert.deepEqual(a.grant.target, { kind: 'category', category: 'combate' });
  const [b] = read(
    'O espadachim ganha um talento de combate adicional.'
  ).grants;
  assert.deepEqual(b.grant.target, { kind: 'category', category: 'combate' });
});

test('reserva, estilo e trabalho em equipe com quantidade', () => {
  const [a] = read(
    'A maga branca pode escolher um talento de reserva como talento bônus. Deve cumprir os pré-requisitos.'
  ).grants;
  assert.deepEqual(a.grant.target, { kind: 'category', category: 'reserva' });
  assert.equal(a.grant.ignorePrerequisites, false);
  const [b] = read(
    'Você pode escolher um talento de estilo, ou qualquer talento que exija um talento de estilo como pré-requisito. Você o recebe como talento bônus, mas ainda precisa cumprir os pré-requisitos.'
  ).grants;
  assert.deepEqual(b.grant.target, { kind: 'category', category: 'estilo' });
  const [c] = read(
    'Um senhor da guerra recebe 3 talentos de trabalho em equipe como talento adicional. Ele deve atender aos pré-requisitos desse talento.'
  ).grants;
  assert.deepEqual(c.grant.target, {
    kind: 'category',
    category: 'trabalho-em-equipe',
  });
  assert.equal(c.grant.count, 3);
});

test('lista sem categoria do banco vira free', () => {
  const [g] = read(
    'Recebe um talento de maestria de item como bônus, funcionando com qualquer arma mágica que empunhar.'
  ).grants;
  assert.equal(g.grant.target.kind, 'free');
  assert.equal(g.confidence, 'baixa');
});

console.log('\nRequires');

test('X ou um talento que o liste como pré-requisito', () => {
  const [g] = read(
    'O atirador recebe Tiro à Queima-Roupa ou um talento que o liste como pré-requisito como talento bônus. Ela deve atender aos pré-requisitos.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'requires',
    name: 'Tiro à Queima-Roupa',
    orSelf: true,
  });
  assert.equal(g.grant.ignorePrerequisites, false);
});

test('qualquer talento que tenha X como pré-requisito', () => {
  const [g] = read(
    'O clérigo recebe como talento bônus qualquer talento que tenha Canalizar Energia como pré-requisito. Ele ainda deve cumprir todos os outros pré-requisitos do talento.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'requires',
    name: 'Canalizar Energia',
  });
});

test('um talento que exija X', () => {
  const [g] = read(
    'O espadachim ganha um talento que exija Foco Crítico e cumpre o pré-requisito desse talento.'
  ).grants;
  assert.deepEqual(g.grant.target, { kind: 'requires', name: 'Foco Crítico' });
});

console.log('\nclassList');

test('talento de Cavaleiro no lugar de um talento de ladino', () => {
  const [g] = read(
    'Um ladino pode ganhar qualquer talento de Cavaleiro para o qual se qualifique no lugar de um talento de ladino. Esse talento pode ser escolhido apenas uma vez.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'classList',
    classSlug: 'cavaleiro',
  });
  assert.match(g.grant.note ?? '', /no lugar de um talento de ladino/);
});

test('três talentos de guerreiro (nível 12)', () => {
  const [g] = read(
    'A partir do 12º nível, o mestre da lança adquire três talentos de guerreiro, usando seu nível de dragão como seu nível de guerreiro.',
    { kind: 'arch', classSlug: 'dragoon' }
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'classList',
    classSlug: 'guerreiros',
  });
  assert.equal(g.grant.count, 3);
  assert.deepEqual(g.grant.levels, [12]);
});

test('a progressão da própria classe não é concessão', () => {
  const r = read(
    'A partir do 2º nível, o cavaleiro recebe um talento de cavaleiro. Ele recebe um talento adicional de cavaleiro a cada 2 níveis após o 2º.',
    { kind: 'feature', classSlug: 'cavaleiro' }
  );
  assert.equal(r.grants.length, 0);
});

test('opção de lista com marcas de negrito: rótulo vira detailLabel', () => {
  const [g] = read(
    'Lâmina e Escudo: O gladiador ganha \u0000BGolpe com Escudo Aprimorado\u0000C ou \u0000BLuta com Duas Armas\u0000C como talento bônus. Ele reduz a penalidade de armadura de qualquer escudo em 2.'
  ).grants;
  assert.deepEqual(g.grant.target, {
    kind: 'oneOf',
    names: ['Golpe com Escudo Aprimorado', 'Luta com Duas Armas'],
  });
  assert.equal(g.grant.detailLabel, 'Lâmina e Escudo');
});

console.log('\nPor nível, flags');

test('No 10º nível… X; No 11º nível… Y', () => {
  const r = read(
    'No 10º nível, o Lançador Distante recebe Saque Rápido como talento bônus, mesmo que não atenda aos pré-requisitos.  No 11º nível, ele recebe Disparo em Movimento como talento bônus, também ignorando pré-requisitos.  No 13º nível, ao usar o talento Disparo em Movimento, o Lançador Distante pode realizar um segundo ataque à distância.'
  ).grants;
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].grant.levels, [10]);
  assert.deepEqual(r[1].grant.levels, [11]);
  assert.ok(r.every((g) => g.grant.ignorePrerequisites === true));
});

test('Nos níveis 15 e 17', () => {
  const [g] = read(
    'Nos níveis 15 e 17, o gladiador ganha o talento Ágil como talento bônus.'
  ).grants;
  assert.deepEqual(g.grant.levels, [15, 17]);
});

test('onRepeat + levelAsBab', () => {
  const [g] = read(
    'O Atirador recebe Foco em Crítico como talento bônus, tratando seu nível de personagem como seu BBA para pré-requisitos. Nos níveis 12 e 16 de Atirador, ela pode selecionar esse talento novamente para obter um talento que tenha Foco em Crítico como pré-requisito.'
  ).grants;
  assert.equal(g.grant.levelAsBab, true);
  assert.deepEqual(g.grant.onRepeat, {
    kind: 'requires',
    name: 'Foco em Crítico',
  });
});

test('não precisa atender: flag vem da frase seguinte', () => {
  const r = read(
    'No 6º nível, um malabarista ganha Desviar Flechas como um talento bônus. No 9º nível, ele ganha Agarrar Flechas como um talento bônus. O malabarista não precisa atender aos pré-requisitos para esses talentos.'
  ).grants;
  assert.equal(r.length, 2);
  assert.ok(r.every((g) => g.grant.ignorePrerequisites === true));
});

test('ignorando pré-requisitos / sem precisar cumprir', () => {
  const [a] = read(
    'O Atirador recebe Desarmar à Distância como talento bônus, ignorando pré-requisitos.'
  ).grants;
  assert.equal(a.grant.ignorePrerequisites, true);
  const [b] = read(
    'Ele recebe o talento Sonhador Experiente como talento bônus, sem precisar cumprir os pré-requisitos.'
  ).grants;
  assert.equal(b.grant.ignorePrerequisites, true);
});

test('conta como possuir o talento X', () => {
  const [g] = read(
    'Essa habilidade conta como possuir o talento Acuidade com Arma para fins de pré-requisitos, e ele pode usar seu Carisma.'
  ).grants;
  assert.equal(g.grant.treatAs, true);
  assert.deepEqual(g.grant.target, {
    kind: 'named',
    names: ['Acuidade com Arma'],
  });
});

console.log('\nFalsos positivos');

test('ganha os benefícios do talento X não concede', () => {
  const r = read(
    'No 9º nível, ele ganha os benefícios do talento Crítico Aprimorado.'
  );
  assert.equal(r.grants.length, 0);
  assert.equal(r.excluded[0].reason, 'beneficios');
});

test('montaria, familiar e aliado não contam', () => {
  assert.equal(
    read(
      'O mago negro que escolher este talento adquire um talento para seu famíliar Familiar.'
    ).grants.length,
    0
  );
  assert.equal(
    read(
      'A montaria é sempre considerada treinada para combate, e recebe Vigor como talento bônus.'
    ).grants.length,
    0
  );
  assert.equal(
    read(
      'Aliados do guerreiro são tratados como se tivessem os mesmos talentos de trabalho em equipe que ele.'
    ).grants.length,
    0
  );
  assert.equal(
    read(
      'O chocobo ganha o talento Ataque Múltiplo mesmo sem possuir três ou mais ataques naturais.'
    ).grants.length,
    0
  );
});

test('a concessão de si mesmo é descartada (só em talento)', () => {
  const r = read('Você ganha Bênção Extra como talento bônus.', {
    kind: 'talent',
    selfName: 'Bênção Extra',
  });
  assert.equal(r.grants.length, 0);
  assert.equal(r.excluded[0].reason, 'self');
  const r2 = read('Concede Ataque Penetrante Maior como talento bônus.', {
    kind: 'talent',
    selfName: 'Ataque Penetrante Maior',
  });
  assert.equal(r2.grants.length, 0);
});

test('+1 para cada talento e a mera menção não são concessão', () => {
  assert.equal(
    read(
      'você recebe um bônus de +1 na sua CA de Escudo (+1 adicional para cada talento que liste Adamantoise Style como pré-requisito).'
    ).grants.length,
    0
  );
  assert.equal(
    read(
      'Você adquire Pilotar e Navegar como perícias de classe ao obter este talento.'
    ).grants.length,
    0
  );
});

test('raça: um talento à sua escolha', () => {
  const [g] = read('Você adquire um talento a sua escolha.').grants;
  assert.equal(g.grant.target.kind, 'free');
});

if (failed) process.exit(1);
console.log('\nTudo certo.');
