/**
 * Regras puras da criação de ficha: `npm run test:creation`.
 * Compra de pontos, bônus raciais (as 13 raças), sub-raça, perícias, idiomas,
 * gil, vida do nível 1 e CD de magias. Sem banco.
 */
import { RACE_CREATION_CHOICES } from '../scripts/data/raceCreationChoices';
import { applyRaceSpeed } from '../lib/staffSpeed';
import assert from 'node:assert/strict';
import {
  attributeTotals,
  castingNumbers,
  checkGrantPicks,
  SKILL_NAMES,
  checkBase,
  creationIssues,
  checkLevel1Picks,
  level1Hp,
  parseGilFormula,
  parseSavingThrows,
  parseSkillChoice,
  pointCost,
  pointsSpent,
  rollAttributeSets,
  rollGil,
  suggestOrder,
} from '../lib/creation';
import {
  addBonus,
  checkRacialPicks,
  parseAbilityIncrease,
  parseCreationGrants,
  parseSpeed,
  raceSpeed,
  racialGrants,
  sumGrants,
  parseBonusOverride,
  parseLanguages,
  raceBonus,
  raceLanguages,
  subraceRule,
  type IRaceRulesInput,
} from '../lib/raceRules';
import racesFixture from './fixtures/races.json';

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

const races = racesFixture as unknown as (IRaceRulesInput & {
  baseOnlyTraits?: unknown[];
})[];
const race = (slug: string) => races.find((r) => r.slug === slug)!;

// ── Compra de pontos ──
test('point buy costs', () => {
  const costs = [8, 9, 10, 11, 12, 13, 14, 15].map(pointCost);
  assert.deepEqual(costs, [0, 1, 2, 3, 4, 5, 7, 9]);
  assert.equal(pointCost(7), null);
  assert.equal(pointCost(16), null);
});
test('point buy: 27 points complete, less is partial, more is refused', () => {
  const ok = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
  assert.equal(pointsSpent(ok), 27);
  assert.deepEqual(checkBase('pointBuy', ok), { ok: true, complete: true });
  const partial = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  assert.equal(pointsSpent(partial), 27);
  const short = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  assert.equal(checkBase('pointBuy', short).complete, false);
  assert.equal(checkBase('pointBuy', short).ok, true);
  const over = { str: 15, dex: 15, con: 15, int: 15, wis: 8, cha: 8 };
  assert.equal(checkBase('pointBuy', over).ok, false);
  assert.equal(checkBase('pointBuy', { str: 16 }).ok, false);
});
test('standard array: each value once', () => {
  const ok = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  assert.equal(checkBase('standardArray', ok).complete, true);
  assert.equal(
    checkBase('standardArray', { ...ok, cha: 15 }).ok,
    false,
    'repeated value'
  );
  assert.equal(checkBase('standardArray', { str: 15 }).complete, false);
});
test('roll: only the rolled totals, and 4d6 drops the lowest', () => {
  const sums = [15, 14, 12, 11, 10, 9];
  const ok = { str: 9, dex: 10, con: 11, int: 12, wis: 14, cha: 15 };
  assert.equal(checkBase('roll', ok, sums).complete, true);
  assert.equal(checkBase('roll', { ...ok, str: 16 }, sums).ok, false);
  assert.equal(checkBase('roll', ok, undefined).ok, false);
  let n = 0;
  const seq = [
    1, 6, 6, 6, 3, 3, 3, 3, 2, 5, 2, 1, 4, 4, 1, 1, 6, 1, 1, 1, 2, 6, 6, 5,
  ];
  const rolled = rollAttributeSets(() => (seq[n++] - 0.5) / 6);
  assert.equal(rolled.sets.length, 6);
  assert.deepEqual(rolled.sets[0], [1, 6, 6, 6]);
  assert.deepEqual(rolled.sums, [18, 9, 9, 9, 8, 17]);
});

// ── Bônus raciais: as 13 raças ──
type Case = [string, string | undefined, Record<string, number>, number[]];
const CASES: Case[] = [
  ['anoes', undefined, { con: 2, str: 1 }, []],
  ['centauros', undefined, { str: 2, wis: 1 }, []],
  ['draconatos', undefined, { str: 2, cha: 1 }, []],
  ['elfo-estelar', undefined, { wis: 2, cha: 1 }, []],
  ['elfos', 'elfos-comuns', { dex: 2, wis: 1 }, []],
  ['elfos', 'drows', { dex: 2, int: 1 }, []],
  ['elfos', 'aerinthalas', { dex: 2, str: 1 }, []],
  ['fadas', undefined, { dex: 2, cha: 1 }, []],
  ['humanos', undefined, {}, [1, 1]],
  ['lapinara', undefined, { dex: 2 }, []],
  ['mesticos', undefined, {}, []],
  ['moogles', undefined, { dex: 2, cha: 1 }, []],
  ['ninfas', undefined, { wis: 2, cha: 1 }, []],
  ['orcs', undefined, { str: 2, con: 1 }, []],
  ['yokais', 'yokai-caninos', { dex: 1 }, [1, 1]],
  ['yokais', 'nagascale', { con: 1 }, [1, 1]],
  ['yokais', 'aquavista', { wis: 1 }, [1, 1]],
];
for (const [slug, sub, fixed, free] of CASES) {
  test(`race bonus: ${slug}${sub ? ` / ${sub}` : ''}`, () => {
    const spec = raceBonus(race(slug), sub);
    assert.deepEqual(spec.fixed, fixed);
    assert.deepEqual(spec.free, free);
  });
}
test('the 13 races are all covered', () => {
  assert.equal(races.length, 13);
  assert.equal(new Set(CASES.map((c) => c[0])).size, 13);
});
test('lapinara: the +1 agility is not an attribute bonus', () => {
  assert.deepEqual(
    parseAbilityIncrease(race('lapinara').abilityScoreIncrease).fixed,
    { dex: 2 }
  );
});
test('yokais: chosen +1 may stack with the subrace fixed +1', () => {
  const spec = raceBonus(race('yokais'), 'yokai-caninos');
  assert.equal(checkRacialPicks(spec, ['dex', 'str']).ok, true);
  const totals = attributeTotals(
    { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    race('yokais'),
    'yokai-caninos',
    ['dex', 'str']
  );
  assert.equal(totals.dex.race, 2);
  assert.equal(totals.str.race, 1);
});
test('racial picks go on different attributes', () => {
  const spec = raceBonus(race('humanos'), undefined);
  assert.equal(checkRacialPicks(spec, ['str', 'str']).ok, false);
  assert.equal(checkRacialPicks(spec, ['str']).complete, false);
  assert.equal(checkRacialPicks(spec, ['str', 'dex']).complete, true);
  assert.equal(checkRacialPicks(raceBonus(race('orcs')), ['str']).ok, false);
});
test('admin override replaces the parsed text', () => {
  const fixed = { ...race('orcs'), abilityBonusOverride: 'FOR+2, CON+2' };
  assert.deepEqual(raceBonus(fixed).fixed, { str: 2, con: 2 });
  assert.deepEqual(parseBonusOverride('NENHUM'), { fixed: {}, free: [] });
  assert.deepEqual(parseBonusOverride('LIVRE+1, LIVRE+1')?.free, [1, 1]);
  assert.equal(parseBonusOverride('  '), null);
  assert.deepEqual(
    addBonus({ fixed: { str: 1 }, free: [] }, { fixed: { str: 1 }, free: [1] }),
    { fixed: { str: 2 }, free: [1] }
  );
});

// ── Sub-raça ──
test('subrace rule', () => {
  assert.equal(subraceRule(race('centauros')).mode, 'none');
  assert.equal(subraceRule(race('mesticos')).mode, 'mixed');
  assert.deepEqual(subraceRule(race('humanos')), {
    mode: 'auto',
    commonSlug: 'humanos-comuns',
  });
  assert.deepEqual(subraceRule(race('elfos')), {
    mode: 'auto',
    commonSlug: 'elfos-comuns',
  });
  assert.equal(subraceRule(race('anoes')).mode, 'required');
  assert.equal(subraceRule(race('orcs')).mode, 'required');
  assert.equal(subraceRule(race('yokais')).mode, 'required');
  const fadas = { ...race('fadas'), baseOnlyTraits: [{ name: 'x' }] };
  assert.deepEqual(subraceRule(fadas), {
    mode: 'optional',
    label: 'Fada comum',
  });
});

// ── Idiomas ──
test('languages', () => {
  assert.deepEqual(
    parseLanguages('Você pode falar, ler e escrever Comum e Anão.'),
    ['Comum', 'Anão']
  );
  assert.deepEqual(parseLanguages(''), []);
  assert.deepEqual(raceLanguages(race('anoes'), 'fornbardun'), [
    'Comum',
    'Anão',
  ]);
  assert.deepEqual(raceLanguages(race('elfos'), undefined), ['Comum']);
  assert.deepEqual(
    raceLanguages(
      { ...race('elfos'), languagesOverride: 'Comum, Élfico' },
      undefined
    ),
    ['Comum', 'Élfico']
  );
  assert.deepEqual(raceLanguages(race('mesticos'), undefined), ['Comum']);
});

// ── Perícias ──
test('skills parse', () => {
  const a = parseSkillChoice(
    'Escolha duas entre Acrobacia, Atletismo, Furtividade, Intuição, Percepção'
  );
  assert.equal(a.n, 2);
  assert.equal(a.list.length, 5);
  const b = parseSkillChoice(
    'Escolha quatro entre: Acrobacia, Atletismo e Furtividade.'
  );
  assert.equal(b.n, 4);
  assert.deepEqual(b.list, ['Acrobacia', 'Atletismo', 'Furtividade']);
  assert.equal(
    parseSkillChoice('Escolha três dentre Adestrar Animais, Natureza').n,
    3
  );
  assert.deepEqual(
    parseSkillChoice('Escolha três dentre Adestrar Animais, Natureza').list,
    ['Lidar com Animais', 'Natureza']
  );
  assert.deepEqual(parseSkillChoice(''), { n: null, list: [] });
  assert.deepEqual(parseSkillChoice('qualquer'), { n: null, list: [] });
});

// ── Gil ──
test('gil formulas', () => {
  assert.deepEqual(parseGilFormula('4d6 × 10'), {
    count: 4,
    sides: 6,
    mult: 10,
    add: 0,
  });
  assert.deepEqual(parseGilFormula('1d100'), {
    count: 1,
    sides: 100,
    mult: 1,
    add: 0,
  });
  assert.deepEqual(parseGilFormula('2d100 + 50'), {
    count: 2,
    sides: 100,
    mult: 1,
    add: 50,
  });
  assert.deepEqual(parseGilFormula('10d6'), {
    count: 10,
    sides: 6,
    mult: 1,
    add: 0,
  });
  assert.equal(parseGilFormula('muito'), null);
  const low = rollGil(parseGilFormula('4d6 × 10')!, () => 0);
  assert.equal(low.total, 40);
  const high = rollGil(parseGilFormula('4d6 × 10')!, () => 0.999);
  assert.equal(high.total, 240);
  assert.equal(rollGil(parseGilFormula('2d100 + 50')!, () => 0).total, 52);
  assert.equal(rollGil(parseGilFormula('2d100 + 50')!, () => 0.999).total, 250);
  assert.equal(rollGil(parseGilFormula('10d6')!, () => 0.999).total, 60);
});

// ── Vida e conjuração ──
test('level 1 HP = full die + CON modifier (min 1)', () => {
  assert.equal(level1Hp(12, 14), 14);
  assert.equal(level1Hp(10, 10), 10);
  assert.equal(level1Hp(6, 8), 5);
  assert.equal(level1Hp(6, 3), 2);
  assert.equal(level1Hp(4, 1), 1);
});
test('spell DC and attack from the class', () => {
  assert.deepEqual(castingNumbers(16, 2), { saveDC: 13, attackBonus: 5 });
  assert.deepEqual(castingNumbers(8, 2), { saveDC: 9, attackBonus: 1 });
});
test('suggest order: casting, then saves, then CON, then DEX', () => {
  assert.deepEqual(suggestOrder('wis', ['wis', 'cha']), [
    'wis',
    'cha',
    'con',
    'dex',
    'str',
    'int',
  ]);
  assert.deepEqual(suggestOrder(undefined, ['str', 'dex']).slice(0, 4), [
    'str',
    'dex',
    'con',
    'int',
  ]);
});

// ── O que falta para enviar ──
test('issues: required vs recommended', () => {
  const none = creationIssues({
    base: {},
    racialPicks: [],
    featureChoices: [],
    skills: [],
    cantrips: 0,
    prepared: 0,
    soft: {},
  });
  assert.ok(none.some((i) => i.step === 'identidade' && i.kind === 'required'));
  assert.ok(none.some((i) => i.step === 'raca'));
  assert.ok(none.some((i) => i.step === 'classe'));
  assert.ok(
    none.some((i) => i.kind === 'recommended' && i.step === 'equipamento')
  );
  const ready = creationIssues({
    name: 'Ana',
    race: race('centauros'),
    klass: {
      skills: parseSkillChoice('Escolha duas entre Acrobacia, Atletismo'),
      featureChoiceCount: 0,
      cantripsKnown: 2,
      preparedLimit: 2,
      caster: true,
    },
    method: 'standardArray',
    base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    racialPicks: [],
    featureChoices: [],
    skills: ['Acrobacia', 'Atletismo'],
    cantrips: 2,
    prepared: 2,
    soft: {
      equipment: true,
      history: true,
      portrait: true,
      extraLanguage: true,
    },
  });
  assert.deepEqual(ready, []);
  const noSpells = creationIssues({
    name: 'Ana',
    race: race('centauros'),
    klass: {
      skills: parseSkillChoice('Escolha duas entre Acrobacia, Atletismo'),
      featureChoiceCount: 0,
      cantripsKnown: 2,
      preparedLimit: 2,
      caster: true,
    },
    method: 'standardArray',
    base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    racialPicks: [],
    featureChoices: [],
    skills: ['Acrobacia', 'Atletismo'],
    cantrips: 0,
    prepared: 0,
    soft: {},
  });
  assert.equal(noSpells.filter((i) => i.step === 'magias').length, 2);
});

test('saving throws parse', () => {
  assert.deepEqual(parseSavingThrows('Destreza, Carisma'), ['dex', 'cha']);
  assert.deepEqual(parseSavingThrows('for, carisma'), ['str', 'cha']);
  assert.deepEqual(parseSavingThrows('Destreza, Con'), ['dex', 'con']);
  assert.deepEqual(parseSavingThrows('Int, Dex'), ['int', 'dex']);
});

// ── Mestiço: o bônus vem das duas origens (ver hybridSheet.test.ts) ──
test('mestiço: no origins, no bonus; a non-mixed race ignores them', () => {
  assert.deepEqual(raceBonus(race('mesticos')), { fixed: {}, free: [] });
  const blood = { origins: [{ race: race('elfos'), dominant: true }] };
  assert.deepEqual(raceBonus(race('orcs'), undefined, blood).fixed, {
    str: 2,
    con: 1,
  });
});

// ── "Concede na criação" ──
test('creation grants: parsing and totals', () => {
  const entries = parseCreationGrants(
    'versatil:1=Versatilidade Adaptativa, talentos:1=Talentosos, pericias:2, idiomas:1, lixo, :3, pericias:0'
  );
  assert.deepEqual(entries, [
    { kind: 'versatile', n: 1, label: 'Versatilidade Adaptativa' },
    { kind: 'talents', n: 1, label: 'Talentosos' },
    { kind: 'skills', n: 2 },
    { kind: 'languages', n: 1 },
  ]);
  assert.deepEqual(sumGrants(entries), {
    skills: 2,
    talents: 1,
    languages: 1,
    versatile: 1,
  });
  assert.deepEqual(parseCreationGrants(''), []);
});
test('creation grants: race + subrace add; the mestiço only has its own block', () => {
  const humanos = {
    ...race('humanos'),
    creationGrants: 'versatil:1, talentos:1',
    subraces: race('humanos').subraces.map((s) =>
      s.slug === 'humanos-comuns'
        ? { ...s, creationGrants: 'pericias:1=Variedade Genética' }
        : s
    ),
  };
  assert.deepEqual(sumGrants(racialGrants(humanos, 'humanos-comuns')), {
    skills: 1,
    talents: 1,
    languages: 0,
    versatile: 1,
  });
  assert.deepEqual(sumGrants(racialGrants(humanos, 'nordicos')), {
    skills: 0,
    talents: 1,
    languages: 0,
    versatile: 1,
  });
  assert.deepEqual(racialGrants(race('mesticos'), undefined), []);
});
test('creation grants: picks are counted, deduplicated and bounded', () => {
  const totals = { skills: 1, talents: 1, languages: 0, versatile: 1 };
  const ok = {
    skills: ['Furtividade'],
    talents: ['alerta'],
    languages: [],
    versatile: [{ kind: 'tool' as const, value: 'Kit de ladrão' }],
  };
  assert.equal(checkGrantPicks(totals, ok, ['Atletismo']).complete, true);
  assert.equal(
    checkGrantPicks(totals, { ...ok, skills: ['Atletismo'] }, ['Atletismo']).ok,
    true,
    'a class pick plus a racial one = expertise'
  );
  assert.equal(
    checkGrantPicks(totals, { ...ok, skills: ['Ofício'] }, []).ok,
    false,
    'not one of the 18'
  );
  assert.equal(
    checkGrantPicks(totals, { ...ok, skills: ['Furtividade', 'Atletismo'] }, [])
      .ok,
    false,
    'too many'
  );
  assert.equal(
    checkGrantPicks(
      totals,
      { ...ok, versatile: [{ kind: 'skill', value: 'Furtividade' }] },
      []
    ).ok,
    true,
    'the two racial grants on one skill = expertise'
  );
  assert.equal(
    checkGrantPicks(
      totals,
      { ...ok, versatile: [{ kind: 'x' as never, value: 'a' }] },
      []
    ).ok,
    false
  );
  assert.equal(
    checkGrantPicks(
      totals,
      { ...ok, versatile: [{ kind: 'tool', value: 'x'.repeat(61) }] },
      []
    ).ok,
    false
  );
  assert.equal(
    checkGrantPicks(totals, { ...ok, talents: [] }, []).complete,
    false
  );
  assert.equal(SKILL_NAMES.length, 18);
  assert.equal(
    checkGrantPicks(
      { ...totals, languages: 1 },
      { ...ok, languages: ['Comum'] },
      [],
      ['Comum']
    ).ok,
    false,
    'already a sheet language'
  );
});
test('creation grants: required to submit', () => {
  const base = {
    name: 'A',
    race: race('centauros'),
    klass: {
      skills: parseSkillChoice('Escolha duas entre Acrobacia, Atletismo'),
      featureChoiceCount: 0,
      cantripsKnown: 0,
      preparedLimit: 0,
      caster: false,
    },
    method: 'standardArray' as const,
    base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    racialPicks: [],
    featureChoices: [],
    skills: ['Acrobacia', 'Atletismo'],
    cantrips: 0,
    prepared: 0,
    soft: {},
  };
  const need = creationIssues({
    ...base,
    grantTotals: { skills: 1, talents: 1, languages: 1, versatile: 1 },
  });
  assert.equal(need.filter((i) => i.kind === 'required').length, 4);
  const done = creationIssues({
    ...base,
    grantTotals: { skills: 1, talents: 1, languages: 1, versatile: 1 },
    grants: {
      skills: ['Furtividade'],
      talents: ['alerta'],
      languages: ['Élfico'],
      versatile: [{ kind: 'instrument', value: 'Alaúde' }],
    },
  });
  assert.equal(done.filter((i) => i.kind === 'required').length, 0);
});

// ── Deslocamento ──
test('speed parsing: the real race texts', () => {
  const cases: [string | undefined, Record<string, unknown>][] = [
    [
      'Seres de pernas curtas e braços largos, são pesados por natureza, os anãos possuem um deslocamento de 7 metros.',
      { walk: 7 },
    ],
    [
      'Seu deslocamento base de caminhada é 7 metros. Seu deslocamento não é reduzido por uso de armadura pesada.',
      {
        walk: 7,
        note: 'Seu deslocamento não é reduzido por uso de armadura pesada.',
      },
    ],
    ['Seu deslocamento base é de 12 metros.', { walk: 12 }],
    ['Seu deslocamento base é de 9 metros.', { walk: 9 }],
    [
      'Seu deslocamento base é de 6 metros em terra e 9 metros em voo.',
      { walk: 6, fly: 9 },
    ],
    [
      'Seu deslocamento base de caminhada é 7 metros. Você também tem um deslocamento de natação de 12 metros.',
      { walk: 7, swim: 12 },
    ],
    ['Seu deslocamento base é de 6 metros.', { walk: 6 }],
    [undefined, {}],
    ['', {}],
    ['9 metros de natação e 4,5 metros de escalada', { swim: 9, climb: 4.5 }],
  ];
  for (const [text, want] of cases)
    assert.deepEqual(parseSpeed(text), want, String(text));
});
test('speed: the subrace text wins over the race text', () => {
  const aqua = {
    ...race('yokais'),
    speed: 'Seu deslocamento base é de 9 metros.',
    subraces: race('yokais').subraces.map((s) =>
      s.slug === 'aquavista'
        ? {
            ...s,
            speed:
              'Seu deslocamento base de caminhada é 7 metros. Você também tem um deslocamento de natação de 12 metros.',
          }
        : s
    ),
  };
  assert.deepEqual(raceSpeed(aqua, 'aquavista'), { walk: 7, swim: 12 });
  assert.deepEqual(raceSpeed(aqua, 'yokai-caninos'), { walk: 9 });
  assert.deepEqual(raceSpeed(race('lapinara')), {});
});
test('speed: the trait texts and the chosen option change it', () => {
  const beasts = {
    name: 'Yokais',
    slug: 'yokais',
    subraces: [
      {
        name: 'Avianos',
        slug: 'avianos',
        speed:
          'Seu deslocamento base é de 9 metros em terra e 9 metros em voo.',
        traits: [
          {
            name: 'Locomoção Aviária',
            description: '',
            options:
              RACE_CREATION_CHOICES.yokais.subraces!.avianos.traits![0].options,
          },
        ],
      },
      {
        name: 'Mustelídeos',
        slug: 'mustelideos',
        speed: 'Seu deslocamento base é de 9 metros.',
        traits: [
          {
            name: 'Mobilidade Mustelídea',
            description:
              '- Deslocamento aquático de 6 m. - Deslocamento de escalada de 6 m.',
            options:
              RACE_CREATION_CHOICES.yokais.subraces!.mustelideos.traits![0]
                .options,
          },
        ],
      },
      {
        name: 'Primatas',
        slug: 'primatas',
        speed: 'Seu deslocamento base é de 9 metros.',
        traits: [
          {
            name: 'Escalada Natural',
            description: 'O Primata possui deslocamento de escalada de 6 m.',
          },
        ],
      },
    ],
  };
  const pick = (subrace: string, name: string, option: string) =>
    raceSpeed(beasts, subrace, [
      { ref: { race: 'yokais', subrace, name }, option },
    ]);
  assert.deepEqual(raceSpeed(beasts, 'primatas'), { walk: 9, climb: 6 });
  assert.deepEqual(raceSpeed(beasts, 'mustelideos'), { walk: 9 });
  const both = 'Mobilidade Mustelídea';
  assert.deepEqual(pick('mustelideos', both, 'Natação'), { walk: 9, swim: 6 });
  assert.deepEqual(pick('mustelideos', both, 'Escalada'), {
    walk: 9,
    climb: 6,
  });
  const wings = 'Locomoção Aviária';
  assert.deepEqual(raceSpeed(beasts, 'avianos'), { walk: 9, fly: 9 });
  assert.deepEqual(pick('avianos', wings, 'Aviano Alado'), { walk: 9, fly: 9 });
  assert.deepEqual(pick('avianos', wings, 'Aviano Terrestre'), { walk: 12 });
});
test('speed: a finished sheet follows the choice, not over a hand edit', () => {
  const before = { walk: 9, fly: 9 };
  const after = { walk: 12 };
  assert.deepEqual(applyRaceSpeed({ walk: 9, fly: 9 }, before, after), after);
  assert.deepEqual(applyRaceSpeed({ walk: 15, fly: 9 }, before, after), {
    walk: 15,
  });
  assert.equal(applyRaceSpeed({ walk: 9 }, { walk: 9 }, { walk: 9 }), null);
});

// ── Escolhas do nível 1: característica com `choice` e concessão `oneOf` ──
const armeiro = {
  feature: 'armeiro',
  name: 'Armeiro',
  description: '',
  label: 'Arma inicial',
  options: ['Pistola de aprendiz', 'Rifle de aprendiz'],
  freeText: false,
};
const estilo = {
  id: 'feature:atirador:estilo-do-atirador#g1',
  origin: 'Estilo do Atirador',
  need: 1,
  ignorePrerequisites: true,
  treatAs: true,
  options: [
    { name: 'Mão Firme', description: '', ok: true, missing: [] },
    {
      name: 'Fora do Catálogo',
      description: '',
      offCatalog: true,
      ok: true,
      missing: [],
    },
    { name: 'Travado', description: '', ok: false, missing: ['nível 3'] },
  ],
};
const picksKlass = { featurePicks: [armeiro], grantPicks: [estilo] };

test('level 1 picks: closed list refuses a value outside it', () => {
  const ok = checkLevel1Picks(
    picksKlass,
    [{ feature: 'armeiro', value: ' Rifle de aprendiz ' }],
    []
  );
  assert.ok(ok.ok);
  assert.deepEqual(ok.featurePicks, [
    { feature: 'armeiro', value: 'Rifle de aprendiz' },
  ]);
  assert.equal(
    checkLevel1Picks(picksKlass, [{ feature: 'armeiro', value: 'Arco' }], [])
      .ok,
    false
  );
  assert.equal(
    checkLevel1Picks(picksKlass, [{ feature: 'outra', value: 'x' }], []).ok,
    false
  );
});

test('level 1 picks: freeText accepts written text up to the limit', () => {
  const free = { featurePicks: [{ ...armeiro, freeText: true }] };
  const send = (value: string) =>
    checkLevel1Picks(free, [{ feature: 'armeiro', value }], []).ok;
  assert.ok(send('Rifle de aprendiz'));
  assert.ok(send('Arma de caçador'));
  assert.equal(send('   '), false);
  assert.equal(send('x'.repeat(500)), false);
});

test('level 1 picks: grant honours options, repeats, need and locks', () => {
  const pick = (name: string, staff = false, n = 1) =>
    checkLevel1Picks(
      picksKlass,
      [],
      Array.from({ length: n }, () => ({ grant: estilo.id, name })),
      staff
    );
  assert.ok(pick('Mão Firme').ok);
  assert.ok(pick('Fora do Catálogo').ok);
  assert.equal(pick('Inexistente').ok, false);
  assert.equal(pick('Mão Firme', false, 2).ok, false);
  assert.equal(pick('Travado').ok, false);
  assert.ok(pick('Travado', true).ok);
  assert.equal(
    checkLevel1Picks(picksKlass, [], [{ grant: 'x#g1', name: 'Mão Firme' }]).ok,
    false
  );
});

test('level 1 picks: required to submit, from the same options', () => {
  const base = {
    name: 'Ana',
    race: race('centauros'),
    klass: {
      skills: { n: 0, list: [] },
      featureChoiceCount: 0,
      ...picksKlass,
      cantripsKnown: 0,
      preparedLimit: 0,
      caster: false,
    },
    base: {},
    racialPicks: [],
    featureChoices: [],
    skills: [],
    cantrips: 0,
    prepared: 0,
    soft: {},
  };
  const messages = (extra: object) =>
    creationIssues({ ...base, ...extra })
      .filter((i) => i.step === 'nivel1')
      .map((i) => i.message);
  assert.equal(messages({}).length, 2);
  assert.equal(
    messages({
      featurePicks: [{ feature: 'armeiro', value: 'Rifle de aprendiz' }],
      grantPicks: [{ grant: estilo.id, name: 'Mão Firme' }],
    }).length,
    0
  );
  // Uma resposta que a lista não tem não conta.
  assert.equal(
    messages({
      featurePicks: [{ feature: 'armeiro', value: 'Arco' }],
      grantPicks: [{ grant: estilo.id, name: 'Inexistente' }],
    }).length,
    2
  );
});

// ── Raças 2.0: o que falta e os avisos ──
test('issues: lineage, creation options, sex (recommended) and surplus grants', () => {
  const dragons = {
    name: 'Draconatos',
    slug: 'draconatos',
    managed: true,
    lineages: [{ slug: 'rubra' }, { slug: 'azul' }],
    subraces: [{ name: 'Thirirl', slug: 'infantaria' }],
  } as unknown as IRaceRulesInput;
  const input = {
    name: 'Ana',
    race: dragons,
    raceChoice: { subrace: 'infantaria' },
    base: {},
    racialPicks: [],
    featureChoices: [],
    skills: [],
    cantrips: 0,
    prepared: 0,
    soft: {},
  };
  const raca = (extra: object) =>
    creationIssues({ ...input, ...extra }).filter((i) => i.step === 'raca');
  assert.ok(
    raca({}).some((i) => i.kind === 'required' && /linhagem/.test(i.message))
  );
  assert.ok(
    !raca({ raceChoice: { subrace: 'infantaria', lineage: 'azul' } }).some(
      (i) => /linhagem/.test(i.message)
    )
  );
  const pending = raca({
    raceChoice: { subrace: 'infantaria', lineage: 'azul' },
    pendingTraitOptions: ['Escolha uma opção de "Sopro Ancestral".'],
  });
  assert.ok(
    pending.some((i) => i.kind === 'required' && /Sopro/.test(i.message))
  );

  // Sexo: aviso recomendado, nunca obrigatório.
  const fairies = {
    name: 'Fadas',
    slug: 'fadas',
    managed: true,
    subraces: [
      { name: 'Leprechauns', slug: 'leprechauns', availability: { sex: 'M' } },
    ],
  } as unknown as IRaceRulesInput;
  const sex = creationIssues({
    ...input,
    race: fairies,
    raceChoice: { subrace: 'leprechauns' },
    sex: 'F',
  }).filter((i) => /masculinos/.test(i.message));
  assert.equal(sex.length, 1);
  assert.equal(sex[0].kind, 'recommended');
  assert.equal(
    creationIssues({
      ...input,
      race: fairies,
      raceChoice: { subrace: 'leprechauns' },
      sex: 'M',
    }).filter((i) => /masculinos/.test(i.message)).length,
    0
  );

  // Concessão que sobra: a raça não concede mais o talento.
  const surplus = creationIssues({
    ...input,
    grantTotals: { skills: 0, talents: 0, languages: 0, versatile: 0 },
    grants: {
      skills: [],
      talents: ['iniciado-das-fadas'],
      languages: [],
      versatile: [],
    },
  });
  assert.ok(
    surplus.some(
      (i) =>
        i.kind === 'recommended' &&
        i.message === 'Talento racial que esta raça não concede.'
    )
  );

  // Evolução (staff) dispensa a sub-raça obrigatória.
  const elf = {
    name: 'Orcs',
    slug: 'orcs',
    subraces: [{ name: 'Gorvash', slug: 'gorvash' }],
  } as unknown as IRaceRulesInput;
  assert.ok(
    creationIssues({ ...input, race: elf, raceChoice: {} }).some(
      (i) => i.step === 'raca' && /exige uma sub-raça/.test(i.message)
    )
  );
  assert.ok(
    !creationIssues({
      ...input,
      race: elf,
      raceChoice: { evolution: 'x' },
    }).some((i) => /exige uma sub-raça/.test(i.message))
  );
});

console.log(`\n${passed} ok`);
