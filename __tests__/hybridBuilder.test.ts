/**
 * Pure logic of the mixed race builder. Every race, trait and row here is
 * INVENTED: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';
import {
  builderNotes,
  cleanChoice,
  describeOffer,
  doneParts,
  dropGrant,
  hasPointMixed,
  evaluateChoice,
  toggleTrait,
  type IBuilderBook,
} from '../lib/hybrid/builder';
import { builderRaces, toClientRow } from '../lib/hybrid/client';
import {
  keptGrantAbilities,
  restoreGrants,
  withoutGrantAbilities,
} from '../lib/hybrid/grantDraft';
import { stripClassAbilities } from '../services/classFeatures.service';
import type { IHybridRace } from '../lib/hybrid/rules';
import { hybridSpeedIssue, realignGrantPicks } from '../lib/hybrid/sheet';
import {
  originBlock,
  originSlots,
  SAME_ORIGIN_REASON,
  withOriginDetail,
  withSlotRace,
  withStrongBlood,
} from '../components/PlayerSheet/CreationView/HybridBuilder/slots';
import { checkGrantPicks, emptyGrantPicks } from '../lib/creation';
import {
  checkRacialPicks,
  hybridBonus,
  sumGrants,
  type IGrantEntry,
} from '../lib/raceRules';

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

const races: IHybridRace[] = [
  {
    slug: 'alfa',
    name: 'Alfa',
    speed: 'Seu deslocamento base é de 9 metros.',
    traits: [trait('Faro')],
    subraces: [{ slug: 'um', name: 'Um', traits: [trait('Salto')] }],
  },
  {
    slug: 'beta',
    name: 'Beta',
    traits: [],
    subraces: [
      {
        slug: 'dois',
        name: 'Dois',
        traits: [trait('A'), trait('B'), trait('Forte'), trait('Fecho')],
      },
    ],
  },
];

const row = (
  race: string,
  name: string,
  more: Partial<IHybridRow> = {}
): IHybridRow => ({
  id: `x-${name}`,
  race,
  trait: name,
  cls: 'C',
  strong: 'no',
  ...more,
});

const rows: IHybridRow[] = [
  row('alfa', 'Faro', { strong: 'yes' }),
  row('alfa', 'Salto', { subrace: 'um' }),
  row('beta', 'A', { subrace: 'dois' }),
  row('beta', 'B', { subrace: 'dois' }),
  row('beta', 'Forte', { subrace: 'dois', cls: 'S' }),
  row('beta', 'Fecho', { subrace: 'dois', cls: 'R' }),
];

const book: IBuilderBook = {
  races: new Map(races.map((r) => [r.slug, r])),
  rows,
  points: 2,
};

const ref = (name: string) => ({ race: 'beta', subrace: 'dois', name });

const full = {
  parents: ['alfa', 'beta'],
  dominantParent: 'alfa',
  parentChoices: { alfa: { subrace: 'um' }, beta: { subrace: 'dois' } },
};

const offerOf = (name: string, choice: typeof full & object) => {
  const result = evaluateChoice(choice, book);
  const offer = result.offers.find((o) => o.ref.name === name)!;
  return describeOffer(choice, result, offer, book);
};

test('client rows carry no source id', () => {
  const sent = toClientRow({ ...rows[0], extra: 'nota' } as IHybridRow);
  assert.ok(!('id' in sent));
  assert.ok(!('extra' in sent));
  assert.equal(sent.cls, 'C');
});

test('lack of points is told apart from a rule', () => {
  const one = toggleTrait(full, ref('A')) as typeof full;
  const short = offerOf('Forte', one);
  assert.equal(short.rule, false);
  assert.match(short.why!, /Custa 2 pontos e só resta 1/);
  const restricted = offerOf('Fecho', full);
  assert.equal(restricted.rule, true);
  assert.match(restricted.why!, /Restrita/);
});

test('leftover points read in the plural', () => {
  const result = evaluateChoice(full, book);
  assert.ok(result.issues.some((i) => i.message.startsWith('Sobram 2 pontos')));
});

test('leftover points are not noted before the strong blood', () => {
  const result = evaluateChoice({ parents: ['alfa', 'beta'] }, book);
  const notes = builderNotes(result, rows, []);
  assert.ok(!notes.some((n) => /^Sobra/.test(n.text)));
});

test('changing the strong blood drops what it now gives or cannot keep', () => {
  const choice = {
    ...full,
    dominantParent: 'beta',
    hybridTraits: [{ race: 'alfa', name: 'Faro' }],
  };
  const same = cleanChoice(choice, book);
  assert.equal(same.removed.length, 0);
  const next = cleanChoice({ ...choice, dominantParent: 'alfa' }, book);
  assert.deepEqual(next.removed, ['Faro (já vem de graça)']);
  assert.equal(next.choice.hybridTraits!.length, 0);
});

test('a removed origin takes its choices and purchases, not the grants', () => {
  const next = cleanChoice(
    {
      ...full,
      parents: ['alfa'],
      hybridTraits: [ref('A')],
      staffTraits: [ref('B')],
    },
    book
  );
  assert.deepEqual(next.removed, ['A']);
  assert.deepEqual(Object.keys(next.choice.parentChoices!), ['alfa']);
  assert.deepEqual(next.choice.staffTraits, [ref('B')]);
});

test('purchases above the budget are dropped', () => {
  const next = cleanChoice(
    { ...full, hybridTraits: [ref('Forte'), ref('A')] },
    book
  );
  assert.deepEqual(next.removed, ['A']);
});

test('no walking speed is a warning once the dominant sub-race is known', () => {
  const none = { ...full, dominantParent: 'beta' };
  const result = evaluateChoice(none, book);
  assert.equal(hybridSpeedIssue(result, rows)?.level, 'warning');
  assert.equal(hybridSpeedIssue(result, rows, { walk: 9 }), null);
  assert.equal(hybridSpeedIssue(evaluateChoice(full, book), rows), null);
  const open = evaluateChoice(
    { parents: ['alfa', 'beta'], dominantParent: 'beta' },
    book
  );
  assert.equal(hybridSpeedIssue(open, rows), null);
});

test('an unplaced attribute point is allowed only in the mixed rules', () => {
  const spec = hybridBonus(evaluateChoice(full, book));
  const check = checkRacialPicks(spec, ['', 'dex']);
  assert.equal(check.ok, true);
  assert.equal(check.complete, false);
  const pure = { fixed: {}, free: [1, 1] };
  assert.equal(checkRacialPicks(pure, ['', 'dex']).ok, false);
});

test('the trail marks a part done only when nothing is missing', () => {
  const result = evaluateChoice(full, book);
  const picks = hybridBonus(result).free.map(
    (_, i) => ['str', 'dex', 'con'][i]
  );
  const done = doneParts(result, builderNotes(result, rows, picks));
  assert.ok(done.origens && done.sangue && done.heranca && done.atributos);
  const missing = doneParts(result, builderNotes(result, rows, []));
  assert.equal(missing.atributos, false);
  assert.equal(missing.resumo, false);
});

const anySkill: IGrantEntry = { kind: 'skills', n: 1, label: 'Livre' };
const closedSkill: IGrantEntry = {
  kind: 'skills',
  n: 1,
  label: 'Fechada',
  only: ['Atletismo', 'Furtividade'],
};
const picked = (skills: string[]) => ({ ...emptyGrantPicks(), skills });

test('a removed grant takes its own skill pick, in any order', () => {
  const before = [anySkill, closedSkill];
  const picks = picked(['Religião', 'Atletismo']);
  assert.deepEqual(realignGrantPicks(picks, before, [closedSkill]).skills, [
    'Atletismo',
  ]);
  assert.deepEqual(realignGrantPicks(picks, before, [anySkill]).skills, [
    'Religião',
  ]);
  assert.deepEqual(
    realignGrantPicks(picks, before, [closedSkill, anySkill]).skills,
    ['Atletismo', 'Religião']
  );
});

test('a pick never slides into a closed list', () => {
  const next = realignGrantPicks(
    picked(['Religião']),
    [anySkill],
    [closedSkill, anySkill]
  );
  assert.deepEqual(next.skills, []);
  assert.equal(
    checkGrantPicks(
      sumGrants([closedSkill]),
      picked(['Religião']),
      [],
      [],
      [closedSkill]
    ).ok,
    false
  );
});

test('versatile picks keep their slot', () => {
  const a: IGrantEntry = { kind: 'versatile', n: 1, label: 'A' };
  const b: IGrantEntry = { kind: 'versatile', n: 1, label: 'B' };
  const value = { kind: 'tool' as const, value: 'Ferraria' };
  const picks = { ...emptyGrantPicks(), versatile: [value] };
  assert.deepEqual(realignGrantPicks(picks, [a, b], [b]).versatile, []);
  assert.deepEqual(realignGrantPicks(picks, [a, b], [b, a]).versatile, [
    { kind: 'skill', value: '' },
    value,
  ]);
});

test('the codex is read-only only when a point-based mixed race exists', () => {
  const mixedRace = (points?: number) => ({
    slug: 'mix',
    name: 'Mix',
    subraces: [],
    managed: true,
    choiceRules: [
      { kind: 'hybridHeritage', name: 'H', ...(points ? { points } : {}) },
    ],
  });
  assert.equal(hasPointMixed([mixedRace()]), false);
  assert.equal(hasPointMixed([mixedRace(2)]), true);
});

test('only the chosen origins and staff grant races are asked for', () => {
  assert.deepEqual(builderRaces({ parents: ['a', 'b'] }), ['a', 'b']);
  assert.deepEqual(
    builderRaces({ parents: ['a'], staffTraits: [{ race: 'g', name: 'x' }] }, [
      'c',
      'd',
      'e',
    ]),
    ['c', 'd', 'g']
  );
  assert.deepEqual(builderRaces(undefined), []);
});

test('the staff may add outside the rules; the player may not', () => {
  for (const hybridTraits of [[ref('Fecho')], [ref('A'), ref('Forte')]]) {
    const before = { ...full, hybridTraits: hybridTraits.slice(0, -1) };
    const next = { ...full, hybridTraits };
    const extra = hybridTraits.at(-1)!;
    const player = cleanChoice(next, book);
    assert.deepEqual(player.removed, [extra.name]);
    assert.equal(player.choice.staffTraits, undefined);
    const staff = cleanChoice(next, book, before);
    assert.deepEqual(staff.removed, []);
    assert.deepEqual(staff.choice.staffTraits, [extra]);
    const undone = dropGrant(staff.choice, extra);
    assert.deepEqual(undone.staffTraits, []);
    assert.deepEqual(undone.hybridTraits, before.hybridTraits);
  }
});

test('the staff is offered what a rule or the budget refuses', () => {
  const result = evaluateChoice(full, book);
  const offer = result.offers.find((o) => o.ref.name === 'Fecho')!;
  assert.equal(describeOffer(full, result, offer, book, true).grant, true);
  assert.equal(describeOffer(full, result, offer, book).grant, undefined);
});

// Leaving the mix and coming back: invented grants.
const kept = { name: 'Dom Inventado', description: 'Texto.' };
const withOption = { name: 'Sopro Inventado', option: 'gelo' };
const derived = [
  { name: kept.name, source: 'race' as const, staffGranted: true },
  { name: withOption.name, source: 'race' as const, option: 'gelo' },
];
const manual = { _id: '1', name: 'Manual', description: 'Zz' };

test('a kept grant is written although the read already lists it', () => {
  const abilities = [manual, ...derived];
  const added = keptGrantAbilities(abilities, [kept, withOption]);
  assert.deepEqual(
    added.map((a) => a.name),
    ['Dom Inventado', 'Sopro Inventado (gelo)']
  );
  // The server drops the derived entries and keeps the added ones.
  assert.deepEqual(stripClassAbilities([...abilities, ...added]), [
    manual,
    ...added,
  ]);
  // A second apply adds nothing.
  assert.deepEqual(
    keptGrantAbilities([...abilities, ...added], [kept, withOption]),
    []
  );
});

test('back to the mix: the saved grants return to the draft', () => {
  const ref = { race: 'gama', name: kept.name };
  const option = { ref, option: 'x' };
  const saved = {
    parents: ['alfa', 'beta'],
    staffTraits: [ref],
    traitOptions: [option],
  };
  const seed = restoreGrants({ parents: ['delta'] }, saved);
  assert.deepEqual(seed, {
    parents: ['delta'],
    staffTraits: [ref],
    traitOptions: [option],
  });
  assert.deepEqual(restoreGrants({ parents: ['delta'] }, {}), {
    parents: ['delta'],
  });
});

test('back to the mix: only the abilities the switch added leave', () => {
  const stored = { _id: '2', ...kept };
  const typed = { name: kept.name, description: 'Outro texto.' };
  const added = keptGrantAbilities([manual], [kept, withOption]);
  assert.deepEqual(
    withoutGrantAbilities(
      [manual, stored, typed, ...derived, ...added],
      [kept, withOption]
    ),
    [manual, stored, typed, ...derived]
  );
});

// The same race twice: invented races, two sub-races or a single one.
const sub = (slug: string) => ({ slug, name: slug.toUpperCase() });
const twins = new Map(
  [
    { slug: 'gama', name: 'Gama', subraces: [sub('x'), sub('y')] },
    { slug: 'delta', name: 'Delta', subraces: [sub('z')] },
  ].map((r) => [r.slug, r])
);
const gama = {
  parents: ['gama', 'gama'],
  parentChoices: { gama: { subrace: 'x' }, 'gama#2': { subrace: 'y' } },
  dominantParent: 'gama#2',
};

test('a single origin stays on the side it was chosen', () => {
  const lone = withSlotRace({}, originSlots({}, 0), 1, 'gama', twins);
  assert.deepEqual(
    originSlots(lone, 1).map((o) => o?.race),
    [undefined, 'gama']
  );
  const both = withSlotRace(lone, originSlots(lone, 1), 0, 'delta', twins);
  assert.deepEqual(both.parents, ['delta', 'gama']);
});

test('swapping one side keeps the sub-race and blood of the other', () => {
  const first = withSlotRace(gama, originSlots(gama, 0), 0, 'delta', twins);
  assert.deepEqual(originSlots(first, 0)[1], {
    key: 'gama',
    race: 'gama',
    subrace: 'y',
    dominant: true,
  });
  const second = withSlotRace(gama, originSlots(gama, 0), 1, 'delta', twins);
  assert.equal(second.dominantParent, undefined);
  assert.deepEqual(second.parentChoices, { gama: { subrace: 'x' } });
});

test('sub-race and strong blood go to one of two origins of a race', () => {
  const changed = withOriginDetail(gama, 'gama#2', { subrace: 'x' });
  assert.equal(changed.parentChoices?.['gama#2']?.subrace, 'x');
  assert.deepEqual(changed.parentChoices?.gama, { subrace: 'x' });
  assert.equal(withStrongBlood(gama, 'gama').dominantParent, 'gama');
});

test('the other origin blocks only what would be identical', () => {
  const [other] = originSlots(gama, 0);
  const why = (race: string, subrace?: string) =>
    originBlock({ race, subrace }, other, twins);
  assert.equal(why('gama'), '');
  assert.equal(why('gama', 'y'), '');
  assert.equal(why('gama', 'x'), SAME_ORIGIN_REASON);
  const [single] = originSlots({ parents: ['delta'] }, 0);
  assert.equal(
    originBlock({ race: 'delta' }, single, twins),
    SAME_ORIGIN_REASON
  );
});

test('a default sub-race never makes the two origins identical', () => {
  const common = new Map([
    [
      'eta',
      {
        name: 'Eta',
        subraces: [{ slug: 'c', name: 'Eta comuns' }, sub('r')],
      },
    ],
  ]);
  const one = { parents: ['eta'] };
  const two = withSlotRace(one, originSlots(one, 0), 1, 'eta', common);
  assert.equal(two.parentChoices?.['eta#2']?.subrace, 'r');
});

console.log(`\n${passed} ok`);
