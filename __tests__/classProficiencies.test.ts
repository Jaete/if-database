/**
 * Proficiencies given by archetypes: `npm run test:class-proficiencies`.
 * Made-up class, no database.
 */
import { isOneHandedMelee, isRangedWeapon } from '../lib/weaponRange';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { redactPlayer } from '../db/players/redact';
import type { IClassKit } from '../db/classes/classKit.d';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import {
  archetypeProficiencies,
  listGrants,
  sheetProficiencies,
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

// ── What the class itself gives: the six real documents ──

const DOCS = path.join(__dirname, '..', 'novas-classes');
const built = new Map<string, IClassKit>();
const classKit = (slug: string): IClassKit => {
  if (!built.has(slug)) {
    const read = (file: string) =>
      fs.readFileSync(path.join(DOCS, file), 'utf8');
    const overlay = JSON.parse(
      read(`${slug}.overlay.json`)
    ) as IClassOverlay & { document: string };
    const { kit, issues } = buildClassDoc(read(overlay.document), overlay);
    assert.deepEqual(
      issues.filter((i) => i.level === 'error'),
      []
    );
    built.set(slug, kit!);
  }
  return built.get(slug)!;
};

const classGrants = (slug: string, archetypeId?: string) =>
  sheetProficiencies(classKit(slug), {
    level: 3,
    race: {},
    ...(archetypeId
      ? { archetype: { id: archetypeId, chosenAtLevel: 3 } }
      : {}),
    techniques: [],
    choices: [],
  });

// Category, training and properties as the item catalog has them.
const WEAPONS = {
  Azagaia: ['armas-de-arremesso', 'Simples', 'Arremesso'],
  'Arco Curto de Elm': ['arcos', 'Simples', 'Munição'],
  'Arco Longo de Elm': ['arcos', 'Marcial', 'Pesada', 'Munição'],
  'Besta de Mão': ['bestas', 'Marcial', 'Munição'],
  Sabre: ['espadas', 'Marcial', 'Acuidade'],
  'Espada Bastarda': ['espadas', 'Marcial', 'Versátil (1d12)'],
  Montante: ['espadas', 'Marcial', 'Pesada'],
  'Machado de Batalha': ['machados', 'Marcial', 'Versátil (1d10)'],
  'Pistola Antiga': ['armas-de-fogo', 'Exótica', 'Munição'],
  Fuzil: ['armas-de-fogo', 'Exótica', 'Pesada', 'Munição'],
  Bumerangue: ['armas-de-arremesso', 'Exótica', 'Arremesso', 'Especial'],
} as const;
type TWeapon = keyof typeof WEAPONS;

const lineWith = (
  grants: ReturnType<typeof classGrants>,
  name: TWeapon,
  options: object = {},
  bare = false
) => {
  const [category, training, ...properties] = WEAPONS[name];
  const copy = {
    refine: 0,
    snapshot: {
      name,
      kind: 'weapon',
      categoryKey: `t17:${category}`,
      categoryName: category,
      tier: null,
      properties,
      ...(bare ? {} : { extra: { categoria: training } }),
      effects: [],
      namedEffects: [],
      weapon: {
        damage: { dice: null, die: null, fixed: 8, abilities: [], bonus: 0 },
        range: null,
        modes: null,
      },
    },
  } as unknown as Parameters<typeof computeWeaponLine>[0];
  return computeWeaponLine(copy, {
    mods: {},
    proficiencyBonus: 2,
    offhandEmpty: true,
    weaponGrants: grants.flatMap((g) => g.weapons ?? []),
    ...options,
  })!;
};
const covered = (slug: string, archetypeId?: string) => {
  const grants = classGrants(slug, archetypeId);
  return (Object.keys(WEAPONS) as TWeapon[]).filter(
    (name) => lineWith(grants, name).attack.proficient
  );
};
const MARTIAL_AND_SIMPLE: TWeapon[] = [
  'Azagaia',
  'Arco Curto de Elm',
  'Arco Longo de Elm',
  'Besta de Mão',
  'Sabre',
  'Espada Bastarda',
  'Montante',
  'Machado de Batalha',
];

test('class weapons: each class covers its own line, and no more', () => {
  assert.deepEqual(covered('guerreiro'), MARTIAL_AND_SIMPLE);
  assert.deepEqual(covered('cavaleiro'), MARTIAL_AND_SIMPLE);
  assert.deepEqual(covered('espadachim'), [
    'Azagaia',
    'Arco Curto de Elm',
    'Sabre',
    'Espada Bastarda',
  ]);
  assert.deepEqual(covered('monge'), ['Azagaia', 'Arco Curto de Elm']);
  assert.deepEqual(covered('atirador'), [
    'Azagaia',
    'Arco Curto de Elm',
    'Pistola Antiga',
  ]);
  assert.deepEqual(covered('arqueiro'), [
    'Azagaia',
    'Arco Curto de Elm',
    'Arco Longo de Elm',
    'Besta de Mão',
  ]);
});

test('an express grant reaches what the class restriction takes away', () => {
  assert.ok(!covered('atirador').includes('Fuzil'));
  assert.ok(covered('atirador', 'soldado-de-infantaria').includes('Fuzil'));
  assert.ok(covered('arqueiro', 'vanguarda').includes('Bumerangue'));
  const boomerang = classKit('arqueiro')
    .archetypes.filter((a) =>
      a.proficiencies?.some((p) => p.list?.label === 'Bumerangue')
    )
    .map((a) => a.id);
  assert.deepEqual(boomerang, ['vanguarda']);
});

test('the staff decision wins over the class', () => {
  const line = lineWith(classGrants('guerreiro'), 'Sabre', {
    weaponOverrides: { 't17:espadas': false },
  });
  assert.equal(line.attack.proficient, false);
});

test('a snapshot without catalog columns has no training, and no error', () => {
  const grants = classGrants('guerreiro');
  const line = lineWith(grants, 'Sabre', {}, true);
  assert.equal(line.attack.proficient, false);
  assert.match(line.warnings[0].message, /Proficiência com Sabre/);
  // A category clause does not depend on the training.
  assert.ok(
    lineWith(classGrants('arqueiro'), 'Besta de Mão', {}, true).attack
      .proficient
  );
});

test('class lines shown in the sheet lists, literal up to the first ";"', () => {
  const shown = (slug: string, archetypeId?: string) =>
    (['weapons', 'armor', 'tools'] as const).map((field) =>
      listGrants(classGrants(slug, archetypeId), field)
    );
  assert.deepEqual(shown('guerreiro'), [
    ['Armas simples e marciais · Guerreiro'],
    [
      'Leves, médias e pesadas · Guerreiro',
      'Escudos: Todos, exceto escudos de torre · Guerreiro',
    ],
    [],
  ]);
  assert.deepEqual(shown('cavaleiro')[1], [
    'Leves, médias e pesadas · Cavaleiro',
    'Escudos: Todos, inclusive escudos de torre · Cavaleiro',
  ]);
  assert.deepEqual(shown('espadachim'), [
    [
      'Armas simples e marciais de Acuidade e espadas de propriedade Versátil · Espadachim',
    ],
    ['Leves · Espadachim'],
    [],
  ]);
  assert.deepEqual(shown('monge'), [
    ['Armas simples e Armas de Monge · Monge'],
    ['Leves e vestimentas · Monge'],
    ['Kit de Caligrafia · Monge'],
  ]);
  assert.deepEqual(shown('atirador'), [
    ['Armas simples e armas de fogo convencionais · Atirador'],
    ['Leves · Atirador'],
    [],
  ]);
  assert.deepEqual(shown('arqueiro'), [
    ['Armas simples, arcos e bestas · Arqueiro'],
    ['Leves · Arqueiro'],
    [],
  ]);
  assert.deepEqual(shown('atirador', 'artilheiro-pesado')[1], [
    'Leves · Atirador',
    'Médias/pesadas · Artilheiro Pesado',
  ]);
  assert.deepEqual(shown('atirador', 'soldado-de-infantaria')[1], [
    'Leves · Atirador',
    'Médias · Soldado de Infantaria',
  ]);
});

test('a hidden archetype keeps the class lines and leaks nothing', () => {
  const grants = classGrants('atirador', 'soldado-de-infantaria');
  const read = redactPlayer(
    {
      archetype: { slug: 'soldado-de-infantaria' },
      classSheet: { proficiencies: grants },
    },
    false,
    new Set(['soldado-de-infantaria'])
  );
  assert.deepEqual(
    read.classSheet.proficiencies,
    grants.filter((g) => g.base)
  );
  assert.ok(read.classSheet.proficiencies!.length > 0);
  assert.doesNotMatch(JSON.stringify(read.classSheet), /Infantaria|Fuzi/i);
});

test('a melee only clause, by training and category', () => {
  const melee = {
    categories: [],
    clauses: [
      {
        training: ['Simples', 'Marcial'],
        categories: ['adagas-e-facas', 'espadas', 'machados'],
      },
    ],
  };
  const covers = (category: string, training: string, name: string) =>
    weaponMatches(melee, {
      categoryKey: `t17:${category}`,
      name,
      extra: { categoria: training },
    });
  assert.ok(covers('espadas', 'Marcial', 'Espada Longa'));
  assert.ok(covers('adagas-e-facas', 'Simples', 'Adaga'));
  assert.ok(!covers('arcos', 'Simples', 'Arco Curto'));
  assert.ok(!covers('bestas', 'Marcial', 'Besta Pesada'));
  assert.ok(!covers('armas-de-fogo', 'Exótica', 'Pistola'));
  assert.ok(!covers('chicotes', 'Exótica', 'Chicote de Couro'));
});

test('a thrown weapon is not melee; a melee one may be thrown', () => {
  const melee = (category: string) =>
    isOneHandedMelee({
      categoryKey: `t17:${category}`,
      properties: ['Arremesso'],
      training: 'Marcial',
    });
  // Projétil Cortante, Azagaia.
  assert.ok(!melee('armas-de-arremesso'));
  assert.ok(melee('adagas-e-facas'));
  assert.ok(melee('lancas-e-armas-de-haste'));
  // The category is not ranged for the combat maths.
  assert.ok(!isRangedWeapon({ categoryKey: 't17:armas-de-arremesso' }));
});

console.log(`\n${passed} testes passaram.`);
