/**
 * Pré-requisito de talento: nomes exigidos, "X ou Y" e o que trava. Puro, sem
 * banco: `npm run test:talents`. As frases são as reais dos tópicos do fórum.
 */
import assert from 'node:assert/strict';
import {
  buildKnownTalentNames,
  parseTalentRequirement,
  talentLockReasons,
  talentNameKey,
  grantedOwning,
  ownedTalentNames,
  unresolvedTalentNames,
} from '../lib/talentLock';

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

const known = buildKnownTalentNames([
  'Pontaria: Saque Rápido',
  'Tiro à Queima-Roupa',
  'Combate em Falange',
  'Apoio de Lança',
  'Foco em Magia',
  'Foco Elemental',
  'Foco em Luz',
  'Foco em Trevas',
  'Ira Divina',
  'Julgamento Divino',
  'Provocar',
  'Antagonizar',
]);
const parse = (text: string, cls: string[] = ['Atirador']) =>
  parseTalentRequirement(text, known, cls);

test('o nome casa sem acento, sem caixa e no plural', () => {
  assert.equal(
    talentNameKey('Tiro à Queima-Roupa'),
    talentNameKey('tiro a queima roupa')
  );
  assert.equal(
    talentNameKey('Combate em Falange'),
    talentNameKey('combates em falanges')
  );
  assert.equal(
    talentNameKey('Foco Elemental (Terra)'),
    talentNameKey('Foco Elemental')
  );
});
test('"talento X" resolve; "Pontaria: X" é citado só por "X"', () => {
  assert.deepEqual(parse('talento Saque Rápido').groups, [
    ['Pontaria: Saque Rápido'],
  ]);
  assert.deepEqual(parse('Talento Tiro à Queima Roupa').groups, [
    ['Tiro à Queima-Roupa'],
  ]);
});
test('"talentos X e Y" pede os dois', () => {
  assert.deepEqual(
    parse('talentos Combate em Falange e Apoio de Lança').groups,
    [['Combate em Falange'], ['Apoio de Lança']]
  );
  assert.deepEqual(
    parse(
      'habilidade de classe Fé, talentos de fé Ira Divina e Julgamento Divino'
    ).groups,
    [['Ira Divina'], ['Julgamento Divino']]
  );
});
test('"X ou Y" vale com qualquer um', () => {
  assert.deepEqual(parse('talento Ira Divina ou Julgamento Divino').groups, [
    ['Ira Divina', 'Julgamento Divino'],
  ]);
  assert.deepEqual(
    parse('Foco em Magia, Foco Elemental, Foco em Luz ou Foco em Trevas')
      .groups,
    [['Foco em Magia', 'Foco Elemental', 'Foco em Luz', 'Foco em Trevas']]
  );
});
test('qualificador antes do nome é ignorado', () => {
  assert.deepEqual(parse('talento de artilharia Saque Rápido').groups, [
    ['Pontaria: Saque Rápido'],
  ]);
  assert.deepEqual(parse('Atirador 8, talento Saque Rápido').groups, [
    ['Pontaria: Saque Rápido'],
  ]);
});
test('nível, atributo e perícia não são talento', () => {
  const r = parse(
    'Atirador 8, Destreza 13, 5 graduações em Intimidar, talento Antagonizar'
  );
  assert.deepEqual(r.groups, [['Antagonizar']]);
  assert.deepEqual(r.level, ['Atirador 8']);
  assert.deepEqual(r.other, ['Destreza 13', '5 graduações em Intimidar']);
});
test('talento ou característica: só informa (a ficha não vê a outra origem)', () => {
  const r = parse('Talento ou característica Provocar');
  assert.deepEqual(r.groups, []);
  assert.equal(r.other.length, 1);
});
test('talento que não existe em lugar nenhum não trava: fica como não resolvido', () => {
  const r = parse('talento Usar Arma Finesse');
  assert.deepEqual(r.groups, []);
  assert.deepEqual(r.unresolved, ['talento Usar Arma Finesse']);
});

const ctx = (level: number, owned: string[] = []) => ({
  level,
  className: 'Atirador',
  known,
  owned,
});
test('nível de classe acima trava e diz qual', () => {
  assert.deepEqual(
    talentLockReasons(
      { name: 'X', prerequisites: 'Atirador 8', requiredLevel: 8 },
      ctx(3)
    ),
    ['Atirador 8']
  );
  assert.deepEqual(
    talentLockReasons(
      { name: 'X', prerequisites: 'Atirador 8', requiredLevel: 8 },
      ctx(8)
    ),
    []
  );
});
test('"Nível N" genérico diz nível', () => {
  assert.deepEqual(
    talentLockReasons({ name: 'X', prerequisites: 'Nível 5' }, ctx(3)),
    ['nível 5']
  );
});
test('talento exigido: travado sem ele, livre com ele', () => {
  const option = {
    name: 'Disparo Reflexivo',
    prerequisites: 'talento Saque Rápido',
  };
  assert.deepEqual(talentLockReasons(option, ctx(2)), [
    'talento Pontaria: Saque Rápido',
  ]);
  assert.deepEqual(
    talentLockReasons(option, ctx(2, ['Pontaria: Saque Rápido'])),
    []
  );
});
test('o talento geral "Saque Rápido" e o "Pontaria: Saque Rápido" coexistem: ambos destravam', () => {
  const both = {
    ...ctx(2),
    known: buildKnownTalentNames(['Pontaria: Saque Rápido', 'Saque Rápido']),
  };
  const option = {
    name: 'Disparo Reflexivo',
    prerequisites: 'talento Saque Rápido',
  };
  // O nome exato do pré-requisito vence: aponta o talento geral.
  assert.deepEqual(talentLockReasons(option, both), ['talento Saque Rápido']);
  for (const owned of ['Saque Rápido', 'Pontaria: Saque Rápido']) {
    assert.deepEqual(
      talentLockReasons(option, { ...both, owned: [owned] }),
      []
    );
  }
  // Um nome que só CONTÉM "Saque Rápido" não destrava.
  assert.deepEqual(
    talentLockReasons(option, { ...both, owned: ['Saque Rápido Aprimorado'] }),
    ['talento Saque Rápido']
  );
});
test('"X ou Y": qualquer um destrava; senão o motivo lista os dois', () => {
  const option = {
    name: 'Z',
    prerequisites: 'talento Ira Divina ou Julgamento Divino',
  };
  assert.deepEqual(talentLockReasons(option, ctx(2)), [
    'um destes talentos: Ira Divina ou Julgamento Divino',
  ]);
  assert.deepEqual(
    talentLockReasons(option, ctx(2, ['julgamento divino'])),
    []
  );
});
test('atributo e perícia não travam', () => {
  assert.deepEqual(
    talentLockReasons(
      { name: 'Z', prerequisites: 'Destreza 13, Intimidar' },
      ctx(1)
    ),
    []
  );
});
test('um talento não se exige a si mesmo', () => {
  assert.deepEqual(
    talentLockReasons(
      { name: 'Provocar', prerequisites: 'talento Provocar' },
      ctx(1)
    ),
    []
  );
});
test('categoria ou adjetivo de uma palavra não é nome de talento', () => {
  assert.deepEqual(unresolvedTalentNames('talento Metamágico'), []);
  assert.deepEqual(unresolvedTalentNames('talento Gerais'), []);
  assert.deepEqual(unresolvedTalentNames('talento Crítico'), []);
  assert.deepEqual(unresolvedTalentNames('talento de Mago Branco'), []);
  assert.deepEqual(unresolvedTalentNames('talento Metacanto'), []);
  // Uma palavra que é nome de verdade continua sendo.
  assert.deepEqual(unresolvedTalentNames('talento Antagonizar'), [
    'Antagonizar',
  ]);
});
test('a classe da ficha também sai da lista de nomes', () => {
  assert.deepEqual(
    unresolvedTalentNames('talento de Xamã Lunar', ['Lunar']),
    []
  );
});
test('o sufixo "de nível N" não faz parte do nome', () => {
  assert.deepEqual(
    unresolvedTalentNames('talento Furtivo Aprimorado de nível 3'),
    ['Furtivo Aprimorado']
  );
});
test('"tratado como se tivesse" não conta como já possuir', () => {
  const option = { key: 'c:saque', name: 'Saque Fantasma' };
  const treat = { name: 'Saque Fantasma', key: 'c:saque', treatAs: true };
  assert.equal(grantedOwning([treat], option), undefined);
  const real = { name: 'Saque Fantasma', key: 'c:saque' };
  assert.equal(grantedOwning([treat, real], option), real);
  // Mas continua valendo para o pré-requisito.
  assert.deepEqual(
    talentLockReasons(
      { name: 'Z', prerequisites: 'talento Saque Fantasma' },
      { ...ctx(1), owned: ownedTalentNames([], [treat]) }
    ),
    []
  );
});

// ── Itens de lista da classe: palavra-chave só no COMEÇO do pedaço ──
const listKnown = buildKnownTalentNames([
  'Golpe Poderoso',
  'Golpe Aleijante',
  'Mordida Animal',
  'Mordida Sangrenta',
  'Dança Mística',
  'Dança da Lâmina',
]);
const listCtx = (level: number, owned: string[] = []) => ({
  level,
  className: 'Berserker',
  known: listKnown,
  owned,
  keywords: ['poder de fúria', 'Poderes de Fúria'],
});
const listLock = (
  prerequisites: string,
  level = 8,
  owned: string[] = [],
  nounOf?: (n: string) => string
) =>
  talentLockReasons(
    { name: 'Golpe Aleijante', prerequisites },
    { ...listCtx(level, owned), nounOf }
  );

test('lista: "poder de fúria X" trava pelo item X', () => {
  assert.deepEqual(listLock('Berserker 8, poder de fúria Golpe Poderoso'), [
    'talento Golpe Poderoso',
  ]);
  assert.deepEqual(
    listLock('Berserker 8, poder de fúria Golpe Poderoso', 8, [
      'Golpe Poderoso',
    ]),
    []
  );
});
test('lista: a palavra-chave só vale no começo do pedaço', () => {
  assert.deepEqual(listLock('característica de classe Dança Mística'), []);
  assert.deepEqual(
    talentLockReasons(
      { name: 'X', prerequisites: 'característica de classe Dança Mística' },
      listCtx(8)
    ),
    []
  );
});
test('lista: sem a palavra-chave o pedaço não vira talento', () => {
  const reasons = talentLockReasons(
    { name: 'X', prerequisites: 'poder de fúria Golpe Poderoso' },
    { ...listCtx(8), keywords: [] }
  );
  assert.deepEqual(reasons, []);
});
test('lista: nounOf muda o texto; sem ele o texto é o de sempre', () => {
  const noun = (n: string) => (n === 'Golpe Poderoso' ? 'poder de fúria' : 'x');
  assert.deepEqual(
    listLock('Berserker 8, poder de fúria Golpe Poderoso', 8, [], noun),
    ['poder de fúria Golpe Poderoso']
  );
  assert.deepEqual(
    listLock('poder de fúria Golpe Poderoso ou Mordida Animal', 8, [], (n) =>
      n === 'Golpe Poderoso' ? 'poder de fúria' : 'talento'
    ),
    ['um destes: poder de fúria Golpe Poderoso ou talento Mordida Animal']
  );
  assert.deepEqual(
    talentLockReasons(
      { name: 'Z', prerequisites: 'talento Saque Rápido' },
      ctx(1)
    ),
    ['talento Pontaria: Saque Rápido']
  );
});
test('lista: "Mordida Animal ou ataque natural de mordida" não trava', () => {
  assert.deepEqual(
    talentLockReasons(
      {
        name: 'Mordida Sangrenta',
        prerequisites:
          'Berserker 4, Mordida Animal ou ataque natural de mordida',
        requiredLevel: 4,
      },
      listCtx(4)
    ),
    []
  );
});

if (failed > 0) process.exit(1);
