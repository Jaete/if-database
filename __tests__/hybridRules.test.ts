/**
 * Hybrid heritage rules: grant, purchase, budget, levels and dependencies.
 * Every race, trait and classification here is INVENTED: the real table is
 * confidential. No database: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../db/citizens/citizen.d';
import {
  evaluateHybrid,
  hybridPointsOf,
  splitStaffPurchases,
  type IHybridRace,
  type IHybridResult,
  type THybridLevel,
} from '../lib/hybrid/rules';
import {
  originEntries,
  originLabels,
  withOrigins,
} from '../lib/hybrid/origins';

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

const rows: IHybridRow[] = [];
const races = new Map<string, IHybridRace>();

type TSpec = [
  name: string,
  cls: IHybridRow['cls'],
  strong: IHybridRow['strong'],
  extra?: Partial<IHybridRow>,
  description?: string,
];

/** Builds a race and its rows together. */
function people(
  slug: string,
  shared: TSpec[],
  subraces: Record<string, TSpec[]>,
  more: Partial<IHybridRace> = {}
) {
  const traits = (list: TSpec[], subrace?: string) =>
    list.map(([name, cls, strong, extra, description]) => {
      rows.push({
        id: `T${rows.length}`,
        race: slug,
        ...(subrace ? { subrace } : {}),
        trait: name,
        cls,
        strong,
        ...extra,
      });
      return { name, description: description ?? `Texto de ${name}.` };
    });
  races.set(slug, {
    slug,
    name: slug,
    managed: true,
    traits: traits(shared),
    subraces: Object.entries(subraces).map(([sub, list]) => ({
      slug: sub,
      name: sub,
      traits: traits(list, sub),
    })),
    ...more,
  });
}

const dep = (race: string, name: string, subrace?: string) => ({
  race,
  ...(subrace ? { subrace } : {}),
  name,
});

// A winged people: a flight that one sub-race lacks.
people(
  'alados',
  [
    [
      'Planar Alto',
      'S',
      'conditional',
      {
        onlySubraces: ['celeste'],
        speed: { fly: 9 },
        flags: ['anatomy'],
      },
      'Voa com as próprias asas.',
    ],
    ['Dom Arcano', 'C', 'yes', { grants: 'fixa:Arcanismo=Dom Arcano' }],
  ],
  {
    celeste: [
      [
        'Mergulho Alto',
        'S',
        'no',
        {
          speed: { fly: 15 },
          requires: [dep('alados', 'Planar Alto'), 'asas'],
          flags: ['anatomy'],
        },
      ],
      ['Pirueta', 'C', 'no', { requires: ['voo'] }],
      ['Dom Maior', 'C', 'no', { requires: [dep('alados', 'Dom Arcano')] }],
    ],
    terrestre: [['Passo Leve', 'C', 'no']],
  }
);

people(
  'pedreiros',
  [
    ['Couro', 'S', 'yes', { flags: ['hpPerLevel'] }],
    ['Segredo', 'R', 'pending'],
    ['Quatro Patas', 'R', 'structural'],
  ],
  {
    sombrio: [
      ['Olhar de Breu', 'C', 'no', {}, 'Tem visão no escuro.'],
      ['Sol Cruel', 'R', 'limitation'],
    ],
    rochoso: [
      ['Fôlego', 'C', 'no'],
      [
        'Fôlego Longo',
        'C',
        'no',
        { requires: [dep('pedreiros', 'Fôlego', 'rochoso')] },
      ],
      ['Casca', 'S', 'no', { flags: ['hpPerLevel'] }],
      ['Crosta', 'C', 'no', {}, 'Sem armadura, CA = 12 + Destreza.'],
    ],
  }
);

people(
  'nomades',
  [
    ['Faro', 'C', 'yes', { grants: 'fixa:Arcanismo=Faro' }],
    ['Pele Lisa', 'C', 'yes', {}, 'CA base igual a 13 + Destreza.'],
  ],
  {
    norte: [
      ['Vista Noturna', 'C', 'no', {}, 'Enxergar na escuridão natural.'],
      ['Chispa', 'C', 'no', { flags: ['pendingMagic'] }],
    ],
    sul: [['Asinhas', 'C', 'no', { requires: ['asas'], flags: ['anatomy'] }]],
  }
);
races.get('nomades')!.traits!.push({ name: 'Novidade', description: 'Nova.' });
races.get('nomades')!.lineages = [{ slug: 'fogo' }];

const trait = (race: string, name: string, subrace?: string) =>
  dep(race, name, subrace);

/** `a` is the dominant origin unless said otherwise. */
const run = (
  a: [string, string],
  b: [string, string],
  bought: ICitizenRaceTraitRef[] = [],
  more: ICitizenRaceChoice = {}
) =>
  evaluateHybrid({
    choice: {
      parents: [a[0], b[0]],
      dominantParent: a[0],
      parentChoices: {
        [a[0]]: { subrace: a[1], lineage: 'fogo' },
        [b[0]]: { subrace: b[1], lineage: 'fogo' },
      },
      hybridTraits: bought,
      ...more,
    },
    races,
    rows,
    points: 2,
  });

const get = (result: IHybridResult, name: string) =>
  result.traits.find((t) => t.ref.name === name);
const offer = (result: IHybridResult, name: string) =>
  result.offers.find((o) => o.ref.name === name);
const messages = (result: IHybridResult, level: THybridLevel) =>
  result.issues.filter((i) => i.level === level).map((i) => i.message);
const has = (result: IHybridResult, level: THybridLevel, part: string) =>
  messages(result, level).some((m) => m.includes(part));

test('activation needs a managed race with a budget', () => {
  const rules = [{ kind: 'hybridHeritage', points: 2 }];
  assert.equal(hybridPointsOf({ managed: true, choiceRules: rules }), 2);
  assert.equal(hybridPointsOf({ choiceRules: rules }), null);
  assert.equal(
    hybridPointsOf({
      managed: true,
      choiceRules: [{ kind: 'hybridHeritage' }],
    }),
    null
  );
});

test('conditional trait: granted only with the right sub-race', () => {
  const winged = run(['alados', 'celeste'], ['pedreiros', 'rochoso']);
  assert.equal(get(winged, 'Planar Alto')?.via, 'strongBlood');
  const grounded = run(['alados', 'terrestre'], ['pedreiros', 'rochoso']);
  assert.equal(get(grounded, 'Planar Alto'), undefined);
});

test('conditional trait: vetoed to that sub-race as secondary too', () => {
  const ref = trait('alados', 'Planar Alto');
  const vetoed = run(['pedreiros', 'rochoso'], ['alados', 'terrestre'], [ref]);
  assert.match(offer(vetoed, 'Planar Alto')?.blocked ?? '', /Vedada/);
  assert.ok(has(vetoed, 'block', 'Vedada'));
  assert.equal(get(vetoed, 'Planar Alto'), undefined);
  const allowed = run(['pedreiros', 'rochoso'], ['alados', 'celeste'], [ref]);
  assert.equal(offer(allowed, 'Planar Alto')?.cost, 2);
  assert.equal(get(allowed, 'Planar Alto')?.via, 'heritage');
});

test('limitation: comes with the dominant, never with the secondary', () => {
  const dominant = run(['pedreiros', 'sombrio'], ['nomades', 'norte']);
  assert.equal(get(dominant, 'Sol Cruel')?.via, 'strongBlood');
  assert.equal(get(dominant, 'Quatro Patas')?.via, 'strongBlood');
  assert.equal(get(dominant, 'Segredo'), undefined);
  assert.equal(get(dominant, 'Olhar de Breu'), undefined);
  const secondary = run(['nomades', 'norte'], ['pedreiros', 'sombrio']);
  assert.equal(get(secondary, 'Sol Cruel'), undefined);
  assert.match(offer(secondary, 'Sol Cruel')?.blocked ?? '', /Restrita/);
});

test('a benefit of a limited secondary sub-race is not reviewed', () => {
  const result = run(
    ['nomades', 'norte'],
    ['pedreiros', 'sombrio'],
    [trait('pedreiros', 'Olhar de Breu', 'sombrio')]
  );
  assert.ok(!has(result, 'review', 'Sol Cruel'));
});

test('offers: no dominant shared, other sub-races or other races', () => {
  const result = run(['pedreiros', 'rochoso'], ['nomades', 'norte']);
  assert.equal(offer(result, 'Couro'), undefined);
  assert.equal(offer(result, 'Olhar de Breu'), undefined);
  assert.equal(offer(result, 'Asinhas'), undefined);
  assert.ok(offer(result, 'Fôlego'));
  assert.ok(offer(result, 'Faro'));
  assert.match(offer(result, 'Novidade')?.blocked ?? '', /classificação/);
  const outside = run(
    ['pedreiros', 'rochoso'],
    ['nomades', 'norte'],
    [trait('alados', 'Dom Arcano')]
  );
  assert.ok(has(outside, 'block', 'não está disponível'));
});

test('unclassified shared trait of the dominant: granted, for review', () => {
  const result = run(['nomades', 'norte'], ['pedreiros', 'rochoso']);
  assert.equal(get(result, 'Novidade')?.via, 'strongBlood');
  assert.ok(has(result, 'review', 'Novidade'));
});

test('budget: over, duplicated, inherited and unspent', () => {
  const casca = trait('pedreiros', 'Casca', 'rochoso');
  const folego = trait('pedreiros', 'Fôlego', 'rochoso');
  const over = run(
    ['nomades', 'norte'],
    ['pedreiros', 'rochoso'],
    [casca, folego]
  );
  assert.equal(over.spent, 3);
  assert.ok(has(over, 'block', '3 de 2'));
  const twice = run(
    ['nomades', 'norte'],
    ['pedreiros', 'rochoso'],
    [folego, folego]
  );
  assert.equal(twice.spent, 1);
  assert.ok(has(twice, 'block', 'duas vezes'));
  assert.ok(has(twice, 'warning', 'Sobra 1 ponto'));
  const inherited = run(
    ['nomades', 'norte'],
    ['pedreiros', 'rochoso'],
    [trait('nomades', 'Faro')]
  );
  assert.ok(has(inherited, 'block', 'já vem pelo Sangue Forte'));
});

test('invalid and incomplete choices', () => {
  const alien = run(['nomades', 'celeste'], ['pedreiros', 'rochoso']);
  assert.ok(has(alien, 'block', 'não é sub-raça'));
  const unknown = run(['nomades', 'norte'], ['ninguem', 'x']);
  assert.ok(has(unknown, 'block', 'não pode ser origem'));
  const empty = evaluateHybrid({ choice: {}, races, rows, points: 2 });
  assert.equal(messages(empty, 'block').length, 0);
  assert.ok(has(empty, 'incomplete', 'origem'));
  assert.ok(has(empty, 'incomplete', 'Sangue Forte'));
  const bare = run(['nomades', ''], ['pedreiros', 'rochoso'], [], {
    parentChoices: {},
  });
  assert.ok(has(bare, 'incomplete', 'sub-raça de nomades'));
  assert.ok(has(bare, 'incomplete', 'linhagem de nomades'));
});

test('dependency on another trait: inert alone, works as a pair', () => {
  const longo = trait('pedreiros', 'Fôlego Longo', 'rochoso');
  const folego = trait('pedreiros', 'Fôlego', 'rochoso');
  const alone = run(['nomades', 'norte'], ['pedreiros', 'rochoso'], [longo]);
  assert.equal(get(alone, 'Fôlego Longo')?.effective, false);
  assert.ok(has(alone, 'warning', 'requer "Fôlego"'));
  assert.equal(messages(alone, 'block').length, 0);
  const pair = run(
    ['nomades', 'norte'],
    ['pedreiros', 'rochoso'],
    [folego, longo]
  );
  assert.equal(get(pair, 'Fôlego Longo')?.effective, true);
});

test('dependency: the same skill from elsewhere does not satisfy it', () => {
  const maior = trait('alados', 'Dom Maior', 'celeste');
  // Arcanismo comes from "Faro", not from the required trait.
  const without = run(['nomades', 'norte'], ['alados', 'celeste'], [maior]);
  assert.equal(get(without, 'Dom Maior')?.effective, false);
  const granted = run(['alados', 'celeste'], ['nomades', 'norte'], [maior]);
  assert.equal(get(granted, 'Dom Maior')?.effective, true);
});

test('dependency on a flight: modification and manoeuvre', () => {
  const dive = trait('alados', 'Mergulho Alto', 'celeste');
  const spin = trait('alados', 'Pirueta', 'celeste');
  const winged = run(['alados', 'celeste'], ['nomades', 'norte'], [dive]);
  assert.equal(get(winged, 'Mergulho Alto')?.effective, true);
  const flying = run(['alados', 'celeste'], ['nomades', 'norte'], [spin]);
  assert.equal(get(flying, 'Pirueta')?.effective, true);
  const secondary = run(['nomades', 'norte'], ['alados', 'celeste'], [dive]);
  assert.equal(get(secondary, 'Mergulho Alto')?.effective, false);
  const noFlight = run(['nomades', 'norte'], ['alados', 'celeste'], [spin]);
  assert.equal(get(noFlight, 'Pirueta')?.effective, false);
});

test('wings come from the dominant anatomy', () => {
  const wings = trait('nomades', 'Asinhas', 'sul');
  const orc = run(['pedreiros', 'rochoso'], ['nomades', 'sul'], [wings]);
  assert.equal(get(orc, 'Asinhas')?.effective, false);
  assert.ok(has(orc, 'warning', 'asas'));
  assert.ok(has(orc, 'review', 'anatomia'));
  const winged = run(['alados', 'celeste'], ['nomades', 'sul'], [wings]);
  assert.equal(get(winged, 'Asinhas')?.effective, true);
  assert.ok(!has(winged, 'review', 'anatomia'));
});

test('secondary anatomy speed waits for the staff', () => {
  const ref = trait('alados', 'Planar Alto');
  const bought = run(['pedreiros', 'rochoso'], ['alados', 'celeste'], [ref]);
  assert.equal(get(bought, 'Planar Alto')?.pendingAnatomy, true);
  assert.ok(has(bought, 'review', 'anatomia'));
  const released = run(['pedreiros', 'rochoso'], ['alados', 'celeste'], [ref], {
    staffTraits: [ref],
  });
  assert.equal(get(released, 'Planar Alto')?.pendingAnatomy, false);
  assert.equal(get(released, 'Planar Alto')?.via, 'staff');
  assert.equal(
    released.traits.filter((t) => t.ref.name === 'Planar Alto').length,
    1
  );
  assert.ok(!has(released, 'review', 'anatomia'));
});

test('staff grants ignore budget, origins and requirements', () => {
  const result = run(
    ['pedreiros', 'rochoso'],
    ['nomades', 'norte'],
    [trait('pedreiros', 'Casca', 'rochoso')],
    { staffTraits: [trait('alados', 'Mergulho Alto', 'celeste')] }
  );
  assert.equal(result.spent, 2);
  assert.equal(get(result, 'Mergulho Alto')?.effective, true);
  assert.equal(messages(result, 'block').length, 0);
});

test('warnings: redundancy and pending magic', () => {
  const result = run(
    ['nomades', 'norte'],
    ['alados', 'celeste'],
    [trait('alados', 'Dom Arcano'), trait('nomades', 'Chispa', 'norte')]
  );
  assert.ok(has(result, 'warning', 'Arcanismo'));
  assert.ok(has(result, 'warning', 'magia'));
  const formulas = run(
    ['nomades', 'norte'],
    ['pedreiros', 'rochoso'],
    [trait('pedreiros', 'Crosta', 'rochoso')]
  );
  assert.ok(has(formulas, 'warning', 'CA'));
  const eyes = run(
    ['pedreiros', 'sombrio'],
    ['nomades', 'norte'],
    [
      trait('pedreiros', 'Olhar de Breu', 'sombrio'),
      trait('nomades', 'Vista Noturna', 'norte'),
    ]
  );
  assert.ok(has(eyes, 'warning', 'visão no escuro'));
});

test('dark vision is read in other wordings, but not when denied', () => {
  const night = races.get('nomades')!.subraces[0].traits![0];
  const original = night.description;
  const both = () =>
    run(
      ['pedreiros', 'sombrio'],
      ['nomades', 'norte'],
      [
        trait('pedreiros', 'Olhar de Breu', 'sombrio'),
        trait('nomades', 'Vista Noturna', 'norte'),
      ]
    );
  night.description = 'Visão na escuridão natural até 12 metros.';
  assert.ok(has(both(), 'warning', 'visão no escuro'));
  night.description = 'Não concede visão na escuridão absoluta.';
  assert.ok(!has(both(), 'warning', 'visão no escuro'));
  night.description = original;
});

test('staff purchases outside the rules are sorted into grants', () => {
  const casca = trait('pedreiros', 'Casca', 'rochoso');
  const folego = trait('pedreiros', 'Fôlego', 'rochoso');
  const segredo = trait('pedreiros', 'Segredo');
  const estranho = trait('alados', 'Passo Leve', 'terrestre');
  const faro = trait('nomades', 'Faro');
  const added = [casca, folego, segredo, estranho, faro];
  const split = splitStaffPurchases(
    {
      choice: {
        parents: ['nomades', 'pedreiros'],
        dominantParent: 'nomades',
        parentChoices: {
          nomades: { subrace: 'norte', lineage: 'fogo' },
          pedreiros: { subrace: 'rochoso' },
        },
        hybridTraits: added,
      },
      races,
      rows,
      points: 2,
    },
    added
  );
  assert.deepEqual(split.outside, [folego, segredo, estranho]);
  assert.deepEqual(split.redundant, [faro]);
});

test('two HP-per-level sources go to review', () => {
  const result = run(
    ['pedreiros', 'rochoso'],
    ['nomades', 'norte'],
    [trait('pedreiros', 'Casca', 'rochoso')]
  );
  assert.ok(has(result, 'review', 'PV por nível'));
});

/** Two sub-races of one race; `dominant` is an origin key. */
const twins = (
  race: string,
  subs: [string?, string?],
  bought: ICitizenRaceTraitRef[] = [],
  dominant: 0 | 1 = 0
) => {
  const choice = withOrigins(
    { hybridTraits: bought },
    subs.map((subrace, i) => ({
      race,
      subrace,
      lineage: 'fogo',
      dominant: i === dominant,
    }))
  );
  return evaluateHybrid({ choice, races, rows, points: 2 });
};

test('origin keys: the second occurrence has its own', () => {
  const choice = withOrigins({}, [
    { race: 'nomades', subrace: 'norte' },
    { race: 'nomades', subrace: 'sul', dominant: true },
  ]);
  const [a, b] = originEntries(choice);
  assert.notEqual(a.key, b.key);
  assert.equal(choice.dominantParent, b.key);
  assert.deepEqual([b.subrace, b.dominant], ['sul', true]);
  // Removing the first re-keys the other, and the strong blood follows.
  const rest = withOrigins(choice, [b]);
  assert.equal(rest.dominantParent, 'nomades');
  assert.equal(originEntries(rest)[0].subrace, 'sul');
  assert.deepEqual(originLabels([a, b], races), ['norte', 'sul']);
  assert.deepEqual(originLabels([a], races), ['nomades']);
});

test('same race: two sub-races mix, without repeating the shared', () => {
  const result = twins('nomades', ['norte', 'sul']);
  assert.equal(messages(result, 'block').length, 0);
  assert.equal(offer(result, 'Faro'), undefined);
  assert.equal(offer(result, 'Pele Lisa'), undefined);
  assert.equal(offer(result, 'Asinhas')?.dominant, false);
  assert.equal(offer(result, 'Asinhas')?.origin, result.origins[1].key);
  assert.equal(offer(result, 'Chispa')?.origin, result.origins[0].key);
});

test('same race: identical blocks, a missing sub-race is only incomplete', () => {
  assert.ok(has(twins('nomades', ['sul', 'sul']), 'block', 'diferentes'));
  const half = twins('nomades', ['sul', undefined]);
  assert.equal(messages(half, 'block').length, 0);
  assert.ok(has(half, 'incomplete', 'sub-raça'));
  races.set('lisos', {
    slug: 'lisos',
    name: 'lisos',
    managed: true,
    subraces: [],
  });
  const bare = evaluateHybrid({
    choice: withOrigins({}, [{ race: 'lisos' }, { race: 'lisos' }]),
    races,
    rows: [
      ...rows,
      { id: 'L', race: 'lisos', trait: 'x', cls: 'A', strong: 'no' },
    ],
    points: 2,
  });
  assert.ok(has(bare, 'block', 'diferentes'));
});

test('anatomy: the other sub-race of the same race waits too', () => {
  const wings = trait('nomades', 'Asinhas', 'sul');
  const result = twins('nomades', ['norte', 'sul'], [wings]);
  assert.equal(get(result, 'Asinhas')?.pendingAnatomy, true);
  assert.ok(has(result, 'review', 'liberar'));
});

test('anatomy: a waiting base satisfies no requirement', () => {
  const planar = trait('alados', 'Planar Alto');
  const spin = trait('alados', 'Pirueta', 'celeste');
  const result = run(
    ['pedreiros', 'rochoso'],
    ['alados', 'celeste'],
    [planar, spin]
  );
  assert.equal(get(result, 'Planar Alto')?.pendingAnatomy, true);
  assert.equal(get(result, 'Pirueta')?.effective, false);
});

console.log(`\n${passed} passed`);
