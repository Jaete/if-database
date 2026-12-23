/**
 * Server wiring of the point-based heritage that needs no database: sanitize,
 * creation issues, the resolved traits and the importer diff. Every race and
 * trait here is INVENTED: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';
import { creationIssues, emptyGrantPicks } from '../lib/creation';
import { MIXED_PAUSED_MESSAGE } from '../lib/hybrid/client';
import { evaluateHybrid } from '../lib/hybrid/rules';
import { heritageView } from '../lib/hybrid/heritage';
import { findAffected } from '../lib/raceDoc/diff';
import {
  buildLineage,
  publicAbility,
  publicLineage,
  raceAbility,
  sanitizeRaceChoice,
} from '../services/raceLineage';
import {
  hybridResolvedTraits,
  raceChoiceIssues,
  resolveRaceTraits,
  raceLabelOf,
} from '../services/raceTraits.service';
import { withOrigins } from '../lib/hybrid/origins';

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

const trait = (name: string) => ({ name, description: `Texto de ${name}.` });

const race = (slug: string, more: object) =>
  ({
    id: slug,
    slug,
    name: slug,
    traits: [],
    subraces: [],
    evolutions: [],
    images: [],
    ...more,
  }) as unknown as IRaceCatalogEntry;

const mixed = (active: boolean) =>
  race('mistura', {
    managed: active,
    choiceRules: [
      { kind: 'dominantBlood', name: 'Sangue' },
      {
        kind: 'hybridHeritage',
        name: 'Herança',
        ...(active ? { points: 2 } : {}),
      },
    ],
  });

const bySlug = new Map(
  [
    race('alfa', {
      traits: [trait('Faro')],
      subraces: [{ slug: 'um', name: 'Um', traits: [trait('Salto')] }],
    }),
    race('beta', {
      subraces: [
        {
          slug: 'dois',
          name: 'Dois',
          traits: [trait('A'), trait('B'), trait('C')],
        },
      ],
    }),
    race('gama', {
      evolutions: [{ slug: 'evo', name: 'Evo', traits: [trait('Dom')] }],
    }),
  ].map((r) => [r.slug, r])
);

const rows: IHybridRow[] = [
  { id: '1', race: 'alfa', trait: 'Faro', cls: 'C', strong: 'yes' },
  {
    id: '2',
    race: 'alfa',
    subrace: 'um',
    trait: 'Salto',
    cls: 'C',
    strong: 'no',
  },
  ...['A', 'B', 'C'].map((name): IHybridRow => ({
    id: name,
    race: 'beta',
    subrace: 'dois',
    trait: name,
    cls: 'C',
    strong: 'no',
  })),
];

const beta = (name: string) => ({ race: 'beta', subrace: 'dois', name });
const dom = { race: 'gama', subrace: 'evolucao:evo', name: 'Dom' };
const input = {
  parents: ['alfa', 'beta'],
  dominantParent: 'alfa',
  parentChoices: {
    alfa: { subrace: 'um' },
    beta: { subrace: 'dois', lineage: 'nenhuma' },
  },
  hybridTraits: [beta('A'), beta('B'), beta('C')],
  staffTraits: [dom],
};

test('active sanitize keeps every purchase: points decide, not the count', () => {
  const out = sanitizeRaceChoice(mixed(true), input, bySlug);
  assert.equal(out.hybridTraits?.length, 3);
  assert.deepEqual(out.parentChoices, {
    alfa: { subrace: 'um' },
    beta: { subrace: 'dois' },
  });
  const noBudget = sanitizeRaceChoice(mixed(false), input, bySlug);
  assert.deepEqual(noBudget, out, 'stored data is not trimmed');
});

test('a mixed race with no budget gives nothing and cannot be submitted', () => {
  const race = mixed(false);
  assert.deepEqual(resolveRaceTraits(race, input), []);
  assert.deepEqual(raceChoiceIssues(race, input), []);
  const lineage = buildLineage(race, input, bySlug, []);
  assert.equal(lineage.mixed, true);
  assert.equal(lineage.hybridCount, undefined);
  assert.deepEqual(lineage.abilityScoreIncrease, []);
  const issues = creationIssues({
    race,
    base: {},
    racialPicks: [],
    featureChoices: [],
    skills: [],
    cantrips: 0,
    prepared: 0,
    soft: {},
  });
  assert.ok(
    issues.some(
      (i) => i.kind === 'required' && i.message === MIXED_PAUSED_MESSAGE
    )
  );
});

test('staffTraits: only the staff writes them, in both states', () => {
  for (const active of [true, false]) {
    const race = mixed(active);
    const stored = { staffTraits: [dom] };
    assert.equal(
      sanitizeRaceChoice(race, input, bySlug).staffTraits,
      undefined
    );
    assert.deepEqual(
      sanitizeRaceChoice(race, { ...input, staffTraits: [] }, bySlug, {
        stored,
      }).staffTraits,
      [dom]
    );
    assert.deepEqual(
      sanitizeRaceChoice(race, {}, bySlug, {
        stored,
        canSetStaffTraits: true,
      }).staffTraits,
      [dom]
    );
    assert.equal(
      sanitizeRaceChoice(race, { staffTraits: [] }, bySlug, {
        stored,
        canSetStaffTraits: true,
      }).staffTraits,
      undefined
    );
  }
});

const result = evaluateHybrid({
  choice: { ...input, hybridTraits: [beta('A'), beta('B')] },
  races: bySlug,
  rows,
  points: 2,
});

test('resolved traits say where each one comes from', () => {
  const traits = hybridResolvedTraits(result, bySlug);
  assert.deepEqual(
    traits.map((t) => [t.name, t.origin, t.via, !!t.staffGranted]),
    [
      ['Faro', 'alfa', 'dominantBlood', false],
      ['A', 'beta · Dois', 'hybridHeritage', false],
      ['B', 'beta · Dois', 'hybridHeritage', false],
      ['Dom', 'gama · Evo', undefined, true],
    ]
  );
  const lineage = buildLineage(
    mixed(true),
    { ...input, hybridTraits: [beta('A'), beta('B')] },
    bySlug,
    traits,
    { result, rows }
  );
  assert.equal(lineage.hybridPicked, 2);
});

test('creation issues come from the evaluation, not from an item count', () => {
  const single = evaluateHybrid({
    choice: {
      ...input,
      staffTraits: [],
      hybridTraits: [beta('A'), beta('B'), beta('C')],
    },
    races: bySlug,
    rows,
    points: 2,
  });
  const issues = creationIssues({
    race: mixed(true),
    hybridIssues: single.issues,
    grants: emptyGrantPicks(),
    base: {},
    racialPicks: [],
    featureChoices: [],
    skills: [],
    cantrips: 0,
    prepared: 0,
    soft: {
      equipment: true,
      history: true,
      portrait: true,
      extraLanguage: true,
    },
  }).filter((i) => i.step === 'raca');
  assert.ok(
    issues.some((i) => i.kind === 'required' && /3 de 2/.test(i.message))
  );
  assert.ok(!issues.some((i) => /herança híbrida\./i.test(i.message)));
});

test('the importer sees staff grants and the origin sub-race', () => {
  const [hit] = findAffected(
    { slug: 'gama', subraces: [], evolutions: [] } as never,
    [
      {
        id: '1',
        name: 'Ficha',
        relation: 'parent',
        raceChoice: {
          staffTraits: [dom],
          parents: ['gama'],
          parentChoices: { gama: { subrace: 'sumiu' } },
        },
      },
    ]
  );
  assert.equal(hit.reasons.length, 2);
  const kept = findAffected(
    { slug: 'gama', evolutions: bySlug.get('gama')!.evolutions } as never,
    [
      {
        id: '1',
        name: 'Ficha',
        relation: 'parent',
        raceChoice: { staffTraits: [dom] },
      },
    ]
  );
  assert.deepEqual(kept, []);
});

// `Escuta` needs a trait the character does not have: it does nothing.
const inertRows = rows.map((row): IHybridRow =>
  row.trait === 'A'
    ? { ...row, requires: [{ race: 'alfa', name: 'Nada' }] }
    : row
);
const inertChoice = { ...input, hybridTraits: [beta('A')] };
const inert = evaluateHybrid({
  choice: inertChoice,
  races: bySlug,
  rows: inertRows,
  points: 2,
});

test('the public read drops warnings, blocks, points and unmet rules', () => {
  const traits = hybridResolvedTraits(inert, bySlug);
  const full = buildLineage(mixed(true), inertChoice, bySlug, traits, {
    result: inert,
    rows: inertRows,
  });
  assert.ok(full.warnings?.length);
  assert.equal(full.pointBased, true);
  assert.equal(full.incomplete, false);
  assert.deepEqual(full.speedModes, {});

  const seen = publicLineage(full);
  assert.equal(seen.warnings, undefined);
  assert.equal(seen.hybridPicked, undefined);
  assert.equal(seen.hybridCount, undefined);
  assert.deepEqual(seen.issues, []);
  assert.equal(seen.incomplete, false);

  const abilities = traits.map((t) => raceAbility(t));
  const mine = abilities.find((a) => a.name === 'A')!;
  assert.equal(mine.noEffect, true);
  assert.equal(publicAbility(mine).noEffect, undefined);
  assert.equal(abilities.find((a) => a.name === 'Dom')?.staffGranted, true);

  const open = publicLineage(
    buildLineage(mixed(true), { parents: ['alfa'] }, bySlug, [], {
      result: evaluateHybrid({
        choice: { parents: ['alfa'] },
        races: bySlug,
        rows,
        points: 2,
      }),
      rows,
    })
  );
  assert.equal(open.incomplete, true);
  assert.deepEqual(open.issues, []);
  assert.equal(open.issueStep, undefined);
});

test('heritage view: matrix rows and staff speed only for the staff', () => {
  const owner = heritageView(inert, inertRows, { walk: 5 }, null);
  assert.equal(owner.points, 2);
  assert.equal(owner.spent, 1);
  assert.ok(owner.issues.length > 0);
  assert.equal(owner.traits.find((t) => t.ref.name === 'A')?.effective, false);
  assert.ok(!('rows' in owner));
  assert.ok(!('classified' in owner));
  assert.ok(!('staffSpeed' in owner));

  const staff = heritageView(inert, inertRows, undefined, {
    rows: inertRows,
    classified: ['alfa'],
  });
  assert.equal(staff.rows?.length, inertRows.length);
  assert.ok(staff.rows?.every((row) => !('id' in row)));
  assert.equal(staff.staffSpeed, null);
});

test('same race: kept, keyed by origin and labelled by sub-race', () => {
  const race = mixed(true);
  const two = structuredClone(bySlug.get('alfa')!);
  two.subraces = ['um', 'dois'].map((slug) => ({
    ...two.subraces[0],
    slug,
    name: `Os ${slug}`,
  }));
  const book = new Map(bySlug).set('alfa', two);
  const choice = withOrigins({}, [
    { race: 'alfa', subrace: 'um' },
    { race: 'alfa', subrace: 'dois', dominant: true },
  ]);
  const clean = sanitizeRaceChoice(race, choice, book);
  assert.deepEqual(clean.parents, ['alfa', 'alfa']);
  assert.equal(clean.dominantParent, choice.dominantParent);
  assert.deepEqual(clean.parentChoices, choice.parentChoices);
  assert.equal(raceLabelOf(race, clean, book), 'Mestiço (Os dois + Os um)');
  const lineage = buildLineage(race, clean, book, []);
  assert.deepEqual(
    lineage.parents.map((p) => p.label),
    ['Os dois', 'Os um']
  );
  assert.equal(new Set(lineage.parents.map((p) => p.key)).size, 2);
});

console.log(`\n${passed} ok`);
