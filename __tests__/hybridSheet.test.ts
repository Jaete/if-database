/**
 * Hybrid heritage numbers: attributes, speeds, anatomy, proficiencies and
 * lineage. Every race, trait and number table here is INVENTED: the real one
 * is confidential. No database: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '../db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import { attributeTotals, skillSources } from '../lib/creation';
import { evaluateHybrid, type IHybridRace } from '../lib/hybrid/rules';
import {
  hybridBiology,
  hybridGrants,
  hybridLanguages,
  hybridSpeed,
  racialGrantsFor,
  speedSentence,
} from '../lib/hybrid/sheet';
import { abilityChips } from '../lib/raceAbilityChips';
import {
  checkRacialPicks,
  describeBonus,
  parseAbilityIncrease,
  parseSpeed,
  raceBonus,
  racialGrants,
  racialPickBlocked,
} from '../lib/raceRules';
import { buildLineage } from '../services/raceLineage';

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
const speedText = (m: number) => `Seu deslocamento base é de ${m} metros.`;

type TTrait = [
  name: string,
  cls: IHybridRow['cls'],
  strong: IHybridRow['strong'],
  extra?: Partial<IHybridRow>,
];

function traitsOf(race: string, list: TTrait[], subrace?: string) {
  return list.map(([name, cls, strong, extra]) => {
    rows.push({
      id: `T${rows.length}`,
      race,
      ...(subrace ? { subrace } : {}),
      trait: name,
      cls,
      strong,
      ...extra,
    });
    return { name, description: `Texto de ${name}.` };
  });
}

type TSub = [bonus: string, traits: TTrait[], more?: object];

function people(
  slug: string,
  shared: TTrait[],
  subraces: Record<string, TSub>,
  more: Partial<IHybridRace> = {}
) {
  races.set(slug, {
    slug,
    name: slug,
    managed: true,
    traits: traitsOf(slug, shared),
    subraces: Object.entries(subraces).map(([sub, [bonus, list, extra]]) => ({
      slug: sub,
      name: sub,
      abilityBonusOverride: bonus,
      traits: traitsOf(slug, list, sub),
      ...extra,
    })),
    ...more,
  });
}

// Free points only, like a people with no fixed attribute.
people(
  'livres',
  [['Curiosidade', 'C', 'yes']],
  { comum: ['', []] },
  {
    abilityBonusOverride: 'LIVRE+1, LIVRE+1, LIVRE+1',
    speed: speedText(9),
    size: 'Médio',
  }
);

people(
  'serranos',
  [],
  {
    // One attribute only.
    teimoso: ['CON+2, LIVRE+1', []],
    // Speed text that comes from its own trait.
    veloz: [
      'DES+1, CON+1, LIVRE+1',
      [['Pernas Longas', 'C', 'no', { speed: { walk: 10 } }]],
      { speed: speedText(10) },
    ],
  },
  { speed: speedText(7), languages: 'Falam Comum e Serrano.' }
);

people(
  'ferreiros',
  [['Ofício', 'C', 'yes', { grants: 'fixa:História' }]],
  { forja: ['CON+1, FOR+1, LIVRE+1', []] },
  { speed: speedText(7), size: 'Médio', maturity: '40', longevity: '300' }
);

people(
  'alados',
  [
    [
      'Planar',
      'S',
      'conditional',
      { speed: { fly: 9 }, flags: ['anatomy'], onlySubraces: ['celeste'] },
    ],
  ],
  {
    celeste: [
      'DES+1, CAR+1, LIVRE+1',
      [
        [
          'Mergulho',
          'S',
          'no',
          {
            speed: { fly: 15 },
            requires: [{ race: 'alados', name: 'Planar' }, 'asas'],
            flags: ['anatomy'],
          },
        ],
      ],
      { speed: 'Seu deslocamento base é de 6 metros em terra.' },
    ],
  }
);

races.get('alados')!.traits![0].description = 'Voa com as próprias asas.';

people(
  'escamosos',
  [],
  {
    mar: [
      'CON+1, SAB+1, LIVRE+1',
      [
        ['Nado', 'C', 'no', { speed: { swim: 9 } }],
        [
          'Membros',
          'C',
          'no',
          {
            optionSpeed: { Nadar: { swim: 6 }, Subir: { climb: 6 } },
          },
        ],
        ['Saber do Mar', 'C', 'no', { grants: 'fixa:História' }],
      ],
      { speed: speedText(9), languages: 'Falam Comum e Escamês.' },
    ],
  },
  {
    lineages: [{ slug: 'brasa', name: 'Brasa', element: 'Fogo', color: 'red' }],
  }
);
races.get('escamosos')!.subraces[0].traits![1].options = [
  { name: 'Nadar', description: 'Nada.' },
  { name: 'Subir', description: 'Sobe.' },
];
races.get('escamosos')!.subraces[0].traits![1].meta = { choice: 'criacao' };

const mixedRace = {
  slug: 'misto',
  name: 'Misto',
  managed: true,
  choiceRules: [
    { kind: 'dominantBlood' },
    { kind: 'hybridHeritage', points: 2 },
  ],
  subraces: [],
};

const ref = (race: string, name: string, subrace?: string) => ({
  race,
  ...(subrace ? { subrace } : {}),
  name,
});

/** `a` is the dominant origin. */
const choiceOf = (
  a: [string, string],
  b: [string, string],
  bought: ICitizenRaceTraitRef[] = [],
  more: ICitizenRaceChoice = {}
): ICitizenRaceChoice => ({
  parents: [a[0], b[0]],
  dominantParent: a[0],
  parentChoices: {
    [a[0]]: { subrace: a[1], lineage: 'brasa' },
    [b[0]]: { subrace: b[1], lineage: 'brasa' },
  },
  hybridTraits: bought,
  ...more,
});

const run = (...args: Parameters<typeof choiceOf>) =>
  evaluateHybrid({ choice: choiceOf(...args), races, rows, points: 2 });

const bonusFor = (a: [string, string], b: [string, string]) =>
  raceBonus(mixedRace, undefined, run(a, b));

test('attributes: an origin with no fixed attribute frees its point', () => {
  const spec = bonusFor(['livres', 'comum'], ['ferreiros', 'forja']);
  assert.deepEqual(spec.fixed, {});
  assert.deepEqual(spec.allowed, [null, ['str', 'con'], null]);
  assert.deepEqual(spec.free, [1, 1, 1]);
  assert.ok(checkRacialPicks(spec, ['cha', 'str', 'wis']).complete);
});

test('attributes: a single fixed attribute gives only +1 to it', () => {
  const spec = bonusFor(['serranos', 'teimoso'], ['livres', 'comum']);
  assert.deepEqual(spec.fixed, { con: 1 });
  assert.deepEqual(spec.allowed, [null, null]);
});

test('attributes: two origins, allowed picks and the +2 cap', () => {
  // The dominant origin takes the first slot whatever the parents order.
  const spec = bonusFor(['ferreiros', 'forja'], ['serranos', 'teimoso']);
  assert.deepEqual(spec.fixed, { con: 1 });
  assert.deepEqual(spec.allowed, [['str', 'con'], null]);
  assert.equal(checkRacialPicks(spec, ['dex', 'str']).ok, false);
  assert.match(
    checkRacialPicks(spec, ['dex']).message ?? '',
    /Força ou Constituição/
  );
  assert.ok(racialPickBlocked(spec, [], 0, 'dex'));
  assert.ok(!checkRacialPicks(spec, ['con', 'con']).ok);
  assert.ok(checkRacialPicks(spec, ['con', 'str']).complete);
  const totals = attributeTotals(
    { con: 10, str: 10, dex: 10 },
    mixedRace,
    undefined,
    ['con', 'dex'],
    run(['ferreiros', 'forja'], ['serranos', 'teimoso'])
  );
  assert.equal(totals.con.race, 2);
  assert.equal(totals.dex.race, 1);
});

test('attributes: restricted points are not read as fixed bonuses', () => {
  const text = describeBonus(
    bonusFor(['ferreiros', 'forja'], ['serranos', 'teimoso'])
  ).join(' ');
  assert.match(text, /entre Força e Constituição/);
  assert.deepEqual(parseAbilityIncrease(text).fixed, { con: 1 });
  assert.equal(abilityChips(text).filter((c) => c.kind === 'fixed').length, 1);
});

test('walk: a number that comes from an exclusive trait is not biological', () => {
  const without = run(['serranos', 'veloz'], ['livres', 'comum']);
  assert.deepEqual(hybridSpeed(without, rows), { walk: 7 });
  const bought = run(
    ['serranos', 'veloz'],
    ['livres', 'comum'],
    [ref('serranos', 'Pernas Longas', 'veloz')]
  );
  assert.deepEqual(hybridSpeed(bought, rows), { walk: 10 });
});

test('walk: no base number at all stays empty; staff values win', () => {
  const result = run(['alados', 'celeste'], ['livres', 'comum']);
  // The sub-race text has its own walk and no speed trait claims it.
  assert.equal(hybridSpeed(result, rows).walk, 6);
  const none = run(['escamosos', 'mar'], ['livres', 'comum']);
  assert.equal(hybridSpeed(none, rows).walk, 9);
  assert.deepEqual(hybridSpeed(none, rows, { walk: 12 }), { walk: 12 });
  assert.deepEqual(hybridSpeed(none, rows, { walk: 0, fly: 3 }), { fly: 3 });
});

test('walk: the matrix default serves who lacks the speed trait', () => {
  const based = rows.map((row) =>
    row.trait === 'Pernas Longas' ? { ...row, baseWalk: 8 } : row
  );
  const pick = (dominant: 'a' | 'b', bought: ICitizenRaceTraitRef[]) => {
    const fast: [string, string] = ['serranos', 'veloz'];
    const other: [string, string] = ['ferreiros', 'forja'];
    const [a, b] = dominant === 'a' ? [fast, other] : [other, fast];
    return evaluateHybrid({
      choice: {
        parents: [a[0], b[0]],
        dominantParent: a[0],
        parentChoices: {
          [a[0]]: { subrace: a[1] },
          [b[0]]: { subrace: b[1] },
        },
        hybridTraits: bought,
      },
      races,
      rows: based,
      points: 2,
    });
  };
  const legs = { race: 'serranos', subrace: 'veloz', name: 'Pernas Longas' };
  assert.equal(hybridSpeed(pick('a', []), based).walk, 8);
  assert.equal(hybridSpeed(pick('a', [legs]), based).walk, 10);
  assert.equal(hybridSpeed(pick('a', []), based, { walk: 5 }).walk, 5);
  // The default belongs to the dominant sub-race only.
  assert.equal(hybridSpeed(pick('b', []), based).walk, 7);
});

test('flight: greatest held value, never summed', () => {
  const plain = run(['alados', 'celeste'], ['livres', 'comum']);
  assert.equal(hybridSpeed(plain, rows).fly, 9);
  const dive = run(
    ['alados', 'celeste'],
    ['livres', 'comum'],
    [ref('alados', 'Mergulho', 'celeste')]
  );
  assert.equal(hybridSpeed(dive, rows).fly, 15);
});

test('anatomy: a secondary flight waits for the staff', () => {
  const planar = ref('alados', 'Planar');
  const bought = run(['serranos', 'teimoso'], ['alados', 'celeste'], [planar]);
  assert.equal(hybridSpeed(bought, rows).fly, undefined);
  const released = run(
    ['serranos', 'teimoso'],
    ['alados', 'celeste'],
    [planar],
    { staffTraits: [planar] }
  );
  assert.equal(hybridSpeed(released, rows).fly, 9);
});

test('swim and climb: from traits and the chosen option only', () => {
  const nado = ref('escamosos', 'Nado', 'mar');
  const limbs = ref('escamosos', 'Membros', 'mar');
  const result = run(
    ['ferreiros', 'forja'],
    ['escamosos', 'mar'],
    [nado, limbs],
    { traitOptions: [{ ref: limbs, option: 'Subir' }] }
  );
  assert.deepEqual(hybridSpeed(result, rows), {
    walk: 7,
    swim: 9,
    climb: 6,
  });
  const text = speedSentence(hybridSpeed(result, rows));
  assert.deepEqual(parseSpeed(text), { walk: 7, swim: 9, climb: 6 });
});

test('biology follows the dominant, languages join both', () => {
  const result = run(['ferreiros', 'forja'], ['escamosos', 'mar']);
  assert.deepEqual(hybridBiology(result), {
    size: 'Médio',
    maturity: '40',
    longevity: '300',
  });
  assert.deepEqual(hybridLanguages(result), ['Comum', 'Escamês']);
});

test('proficiencies: from held traits, a repetition counts once', () => {
  const lore = ref('escamosos', 'Saber do Mar', 'mar');
  const result = run(['ferreiros', 'forja'], ['escamosos', 'mar'], [lore]);
  const block = { creationGrants: 'pericias:1' };
  const grants = hybridGrants(block, result);
  assert.deepEqual(
    grants.map((g) => [g.kind, g.label]),
    [
      ['skills', undefined],
      ['fixedSkill', 'Ofício'],
      ['fixedSkill', 'Saber do Mar'],
    ]
  );
  const sources = skillSources(
    [],
    grants,
    { skills: [], versatile: [] },
    { managed: true }
  );
  assert.equal(sources.get('História')?.length, 1);
});

test('racialGrantsFor: dormant and pure races read as before', () => {
  const book = { races, rows };
  const choice = choiceOf(['ferreiros', 'forja'], ['livres', 'comum']);
  const dormant = {
    ...mixedRace,
    managed: false,
    creationGrants: 'idiomas:1',
  };
  assert.deepEqual(
    racialGrantsFor(dormant, choice, book),
    racialGrants(dormant)
  );
  const active = { ...mixedRace, creationGrants: 'idiomas:1' };
  assert.equal(racialGrantsFor(active, choice, book).length, 2);
  const pure = {
    name: 'p',
    slug: 'p',
    subraces: [{ name: 's', slug: 's', creationGrants: 'pericias:2' }],
  };
  assert.deepEqual(racialGrantsFor(pure, { subrace: 's' }, book), [
    { kind: 'skills', n: 2 },
  ]);
});

test('lineage: both origins, points, speed and element', () => {
  const catalog = races as unknown as Map<string, IRaceCatalogEntry>;
  const mixed = {
    ...mixedRace,
    images: [],
    evolutions: [],
    traits: [],
    unique: false,
  } as unknown as IRaceCatalogEntry;
  const choice = choiceOf(
    ['ferreiros', 'forja'],
    ['escamosos', 'mar'],
    [ref('escamosos', 'Nado', 'mar')]
  );
  const result = evaluateHybrid({ choice, races, rows, points: 2 });
  const lineage = buildLineage(mixed, choice, catalog, [], { result, rows });
  assert.equal(lineage.hybridPicked, 1);
  assert.equal(lineage.hybridCount, 2);
  assert.equal(lineage.draconic?.element, 'Fogo');
  assert.equal(lineage.maturity, '40');
  assert.equal(lineage.languages, 'Comum, Escamês');
  assert.equal(parseSpeed(lineage.speed).swim, 9);
  assert.deepEqual(
    lineage.parents.map((p) => p.subrace?.slug),
    ['forja', 'mar']
  );
  assert.ok(lineage.warnings?.some((w) => w.includes('Sobra 1 ponto')));
  assert.deepEqual(lineage.issues, []);
  const dormant = buildLineage(mixed, choice, catalog, []);
  assert.equal(dormant.warnings, undefined);
  assert.deepEqual(dormant.abilityScoreIncrease, []);
});

console.log(`\n${passed} passed`);
