/**
 * Proficiencies given by archetypes: `npm run test:class-proficiencies`.
 * Made-up class, no database.
 */
import assert from 'node:assert/strict';
import { redactPlayer } from '../db/players/redact';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import {
  archetypeProficiencies,
  listGrants,
  skillGrantOrigins,
  weaponMatches,
} from '../lib/classRules/proficiencies';
import { buildKitSheet } from '../lib/classRules/sheetView';
import { computeWeaponLine } from '../lib/combatMath';
import {
  proficiencyLevel,
  setStaffLevel,
  sourceCaption,
  sourcesWithGrants,
  staffSkillChange,
  type ISkillSource,
} from '../lib/skills';
import { kit as fixture } from './fixtures/classRules/kit';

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

const PISTOLS = {
  categories: ['pistolas'],
  named: { categories: ['armas-de-fogo'], word: 'pistola' },
};

const kit: IClassKit = structuredClone(fixture);
const given = kit.powers.find((p) => p.origin === 'archetype')!;
const archetype = kit.archetypes.find((a) => a.id === given.archetypeId)!;
given.level = 3;
archetype.name = 'Atirador';
archetype.proficiencies = [
  { powerId: given.id, skill: 'Acrobacia' },
  {
    powerId: given.id,
    list: { field: 'weapons', label: 'Pistolas' },
    weapons: PISTOLS,
  },
];

const player = (level: number, id: string | null = archetype.id) => ({
  level,
  ...(id ? { archetype: { slug: id } } : {}),
});
const grantsAt = (level: number, id: string | null = archetype.id) =>
  archetypeProficiencies(kit, {
    level,
    race: {},
    ...(id ? { archetype: { id, chosenAtLevel: 3 } } : {}),
    techniques: [],
    choices: [],
  });

const CLASS = { source: 'class' };
const stored = { proficiencySources: [CLASS] };

test('the grant starts with the ability and leaves with the archetype', () => {
  assert.equal(grantsAt(2).length, 0);
  assert.equal(grantsAt(3).length, 2);
  assert.equal(grantsAt(20, null).length, 0);
  assert.deepEqual(listGrants(grantsAt(3), 'weapons'), ['Pistolas · Atirador']);
});

test('proficiency, or specialization when already proficient', () => {
  const origins = skillGrantOrigins(grantsAt(3), 'Acrobacia');
  assert.deepEqual(origins, ['Atirador']);
  const level = (entry?: Parameters<typeof sourcesWithGrants>[0]) =>
    proficiencyLevel({
      proficiencySources: sourcesWithGrants(entry, origins),
    });
  assert.equal(level(undefined), 1);
  assert.equal(level(stored), 2);
  assert.equal(level({ proficient: true }), 2);
  // Never beyond specialization, and the origin is still named.
  const both = { proficiencySources: [CLASS, { source: 'race' }] };
  assert.equal(level(both), 2);
  assert.equal(
    sourceCaption(sourcesWithGrants(both, origins)),
    'Classe + Raça + Arquétipo · Atirador'
  );
  // Removing the archetype leaves what the other sources give, untouched.
  assert.deepEqual(sourcesWithGrants(stored, []), [CLASS]);
  assert.deepEqual(stored.proficiencySources, [CLASS]);
});

test('a staff decision on the skill is final', () => {
  const none = { proficiencySources: [], staffOverride: true };
  assert.deepEqual(sourcesWithGrants(none, ['Atirador']), []);
  const all = sourcesWithGrants(stored, ['Atirador']);
  assert.equal(setStaffLevel(all, 0).length, 0);
});

interface IEntry {
  proficiencySources: ISkillSource[];
  staffOverride?: boolean;
}
const ORIGINS = ['Atirador'];
const shown = (entry: IEntry | undefined, origins = ORIGINS) =>
  proficiencyLevel({
    proficiencySources: sourcesWithGrants(entry, origins),
  });
/** One click of the staff on the skill's pip: 0 → 1 → 2 → 0. */
const click = (entry?: IEntry, origins = ORIGINS): IEntry => {
  const change = staffSkillChange(
    entry,
    origins,
    (shown(entry, origins) + 1) % 3
  );
  return {
    proficiencySources: change.sources,
    ...(change.staffOverride ? { staffOverride: true } : {}),
  };
};
const STAFF = { source: 'staff' };

test('a staff click never stores the share of a grant', () => {
  const two = click();
  assert.equal(shown(two), 2);
  assert.deepEqual(two, { proficiencySources: [STAFF] });
  // The archetype leaves: only what the staff added stays.
  assert.equal(shown(two, []), 1);

  const none = click(two);
  assert.equal(shown(none), 0);
  assert.equal(none.staffOverride, true);

  const back = click(none);
  assert.equal(shown(back), 1);
  assert.deepEqual(back, { proficiencySources: [] });
  assert.equal(shown(back, []), 0);
});

test('a staff click keeps the other sources and does not copy the grant', () => {
  const classed = { proficiencySources: [CLASS] };
  assert.equal(shown(classed), 2);
  const none = click(classed);
  assert.equal(shown(none), 0);
  // What the staff removed stays removed; the grant comes back on its own.
  const one = click(none);
  assert.deepEqual(one, { proficiencySources: [] });
  assert.deepEqual(click(one), { proficiencySources: [STAFF] });
});

test('without a grant a staff level is stored whole, and is final', () => {
  const one = click(undefined, []);
  assert.deepEqual(one, { proficiencySources: [STAFF], staffOverride: true });
  assert.equal(shown(one), 1);
  // An entry already decided by the staff reads as before.
  assert.equal(shown({ proficiencySources: [CLASS], staffOverride: true }), 1);
});

test('light firearms: by category, or by name in the broad one', () => {
  const match = (categoryKey: string, name: string) =>
    weaponMatches(PISTOLS, { categoryKey, name });
  assert.ok(match('t17:pistolas', 'Executioner'));
  assert.ok(match('app:armas-de-fogo', 'Pistola Antiga'));
  assert.ok(!match('app:armas-de-fogo', 'Mosquete Antigo'));
  assert.ok(!match('app:rifles', 'Rifle'));
});

test('the weapon line counts the grant; the staff decision still wins', () => {
  const copy = {
    refine: 0,
    snapshot: {
      name: 'Pistola Antiga',
      kind: 'weapon',
      categoryKey: 'app:armas-de-fogo',
      categoryName: 'Armas de fogo',
      tier: null,
      properties: [],
      effects: [],
      namedEffects: [],
      notes: [],
      slots: ['hand'],
      twoHanded: false,
      weapon: {
        damage: { dice: null, die: null, fixed: 8, abilities: [], bonus: 0 },
        range: null,
        extraRange: null,
        shots: null,
        reload: null,
      },
    },
  } as unknown as Parameters<typeof computeWeaponLine>[0];
  const proficient = (o: object) =>
    computeWeaponLine(copy, {
      mods: {},
      proficiencyBonus: 2,
      offhandEmpty: true,
      ...o,
    })!.attack.proficient;
  assert.equal(proficient({}), false);
  assert.equal(proficient({ weaponGrants: [PISTOLS] }), true);
  assert.equal(
    proficient({
      weaponGrants: [PISTOLS],
      weaponOverrides: { 'app:armas-de-fogo': false },
    }),
    false
  );
});

test('the public sheet carries grants of a published, visible archetype', () => {
  const published = {
    edition: 2,
    kit: { ...kit, status: 'published' as const },
  };
  assert.equal(
    buildKitSheet(player(3), published)?.proficiencies?.[0].origin,
    'Atirador'
  );
  assert.equal(buildKitSheet(player(2), published)?.proficiencies, undefined);
  assert.equal(
    buildKitSheet(player(3), { edition: 2, kit })?.proficiencies,
    undefined
  );
  const hidden = structuredClone(published);
  hidden.kit.archetypes.find((a) => a.id === archetype.id)!.status = 'reserved';
  assert.equal(buildKitSheet(player(3), hidden)?.proficiencies, undefined);
  assert.equal(buildKitSheet(player(3), { edition: 1 }), undefined);

  const read = redactPlayer(
    {
      archetype: { slug: archetype.id },
      classSheet: buildKitSheet(player(3), published),
    },
    false,
    new Set([archetype.id])
  );
  assert.ok(!JSON.stringify(read).includes('Atirador'));
});

test('legacy debt fields of a hidden archetype never leave a public read', () => {
  const doc = {
    archetype: { slug: archetype.id },
    levelLocks: [
      {
        level: 3,
        manaOwed: 4,
        reopened: { manaDebt: 4, chiDebt: 2 },
      },
    ],
  };
  const read = redactPlayer(doc, false, new Set([archetype.id]));
  assert.doesNotMatch(JSON.stringify(read), /manaOwed|manaDebt|chiDebt/);
});

console.log(`\n${passed} testes passaram.`);
