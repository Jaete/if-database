/**
 * Class rules the Monge brought: chosen Chi attribute, unarmored defense,
 * martial arts, a declinable starting weapon and races without Chi.
 * `npx tsx __tests__/mongeRules.test.ts`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc } from '../lib/classDoc';
import {
  dueChoices,
  sheetPendings,
  validateTechniques,
} from '../lib/classRules/choices';
import {
  heldChoices,
  optionError,
  optionStates,
} from '../lib/classRules/options';
import { judgeTechnique } from '../lib/kitDraft';
import type { ILevelLock } from '../lib/levelUp';
import { classEnergyAttribute } from '../lib/classRules/hp';
import { raceLacksChi, withoutChiDie } from '../lib/classRules/raceEnergy';
import {
  SIZE_UNKNOWN_NOTE,
  archetypeEligibility,
  sizeWarnings,
  techniqueCatalog,
  techniqueEligibility,
} from '../lib/classRules/eligibility';
import {
  sheetProficiencies,
  skillGrantOrigins,
} from '../lib/classRules/proficiencies';
import { raceSizeOf } from '../lib/classRules/size';
import { openSlots, slotLevels } from '../lib/classRules/slots';
import type { ISheetTechnique } from '../lib/classRules/types';
import {
  proficiencyLevel,
  sourceCaption,
  sourcesWithGrants,
} from '../lib/skills';
import { buildKitSheet } from '../lib/classRules/sheetView';
import {
  computeArmorClass,
  computeUnarmedLine,
  computeWeaponLine,
} from '../lib/combatMath';
import {
  DECLINED_GRANT,
  creationSheetOf,
  kitCreationIssues,
  mergeKitDraft,
} from '../lib/creationKit';
import {
  conEditPools,
  openSealedLevel,
  poolDie,
  rebalancePools,
  sealKitLevel,
  takeLateArchetype,
  undoKitLock,
  type IKitSealContext,
  type IKitState,
} from '../lib/levelUpKit';
import type { IItemSnapshot } from '../lib/sheetItems';

const DOCS = path.join(__dirname, '..', 'novas-classes');
const source = fs.readFileSync(
  path.join(DOCS, 'IF_2.0_F07_Monge_Ficha_e_Arquetipos_v0.9.md'),
  'utf8'
);
const overlay = JSON.parse(
  fs.readFileSync(path.join(DOCS, 'monge.overlay.json'), 'utf8')
);
const built = buildClassDoc(source, overlay);
const kit = built.kit!;

const tests: [string, () => void][] = [];
const test = (name: string, fn: () => void) => tests.push([name, fn]);

const choices = (energy: string, defense = 'des') => [
  { setId: 'atributo-energetico', optionId: energy },
  { setId: 'atributo-da-defesa-desarmada', optionId: defense },
];

const stats = (con: number, wis: number) => ({
  con: { total: con },
  wis: { total: wis },
});

const state = (energy: string, level = 3): IKitState => ({
  level,
  archetypeSlug: null,
  picks: { techniques: [], choices: choices(energy) },
  talents: [],
  stats: stats(12, 18),
  skills: [],
  locks: [],
});

test('the document imports with the combat rules', () => {
  assert.deepEqual(
    built.issues.filter((i) => i.level === 'error'),
    []
  );
  assert.equal(kit.combat?.unarmored?.integrated?.powerId !== undefined, true);
  assert.deepEqual(
    kit.combat?.martialArts?.dice.map((d) => `${d.fromLevel}:${d.dice}`),
    ['1:1d6', '5:1d8', '9:1d10', '13:1d12', '17:2d6']
  );
  assert.ok(!JSON.stringify(kit.sharedRules).includes('peso em kg'));
  assert.ok(kit.sharedRules.some((r) => r.startsWith('Manipulação Básica')));
});

test('Chi follows the chosen attribute, at every level', () => {
  assert.equal(classEnergyAttribute(choices('sab')), 'wis');
  assert.equal(classEnergyAttribute([]), 'con');
  const none = { ...state('con'), level: 0 };
  // d10: 10 + 2 x 5, plus the modifier per level (CON +1, WIS +4).
  const con = rebalancePools(kit, none, state('con'));
  const wis = rebalancePools(kit, none, state('sab'));
  assert.equal(con.chi?.max, 23);
  assert.equal(wis.chi?.max, 32);
});

test('a staff edit of WIS or of the choice moves the Chi', () => {
  const base = { ...state('sab'), chi: { max: 32, current: 32 }, hp: 30 };
  assert.equal(conEditPools(kit, base, stats(12, 20)).chi?.max, 35);
  assert.equal(conEditPools(kit, base, stats(16, 18)).chi?.max, 32);
  const recast = conEditPools(kit, base, base.stats, null, state('con').picks);
  assert.equal(recast.chi?.max, 23);
});

const sheetOf = (energy: string, level: number, extra = {}) =>
  buildKitSheet(
    {
      level,
      archetype: { slug: 'punho-da-ruptura' },
      classPicks: { techniques: [], choices: choices(energy, 'sab') },
      playerStats: { con: { modifier: 1 }, wis: { modifier: 4 } },
      ...extra,
    },
    { edition: 2, kit: { ...kit, status: 'published' } }
  )!;

test('the energetic DC uses the chosen attribute', () => {
  assert.equal(sheetOf('sab', 5).archetype?.dc, '15, com Sabedoria');
  assert.equal(sheetOf('con', 5).archetype?.dc, '12, com Constituição');
});

test('the sheet carries the formulas and the die of the level', () => {
  assert.deepEqual(sheetOf('con', 5).combat?.unarmored?.formulas, [['wis']]);
  assert.equal(sheetOf('con', 17).combat?.martialArts?.dice, '2d6');
  const learned = sheetOf('con', 11, {
    classPicks: {
      choices: choices('con'),
      techniques: [
        {
          slotLevel: 11,
          powerId: kit.combat!.unarmored!.integrated!.powerId,
          acquiredAtLevel: 11,
        },
      ],
    },
  });
  assert.deepEqual(learned.combat?.unarmored?.formulas, [
    ['dex'],
    ['dex', 'wis'],
  ]);
});

const snapshot = (over: Partial<IItemSnapshot>): IItemSnapshot => ({
  name: 'Item',
  slug: 'item',
  kind: 'armor',
  categoryKey: 't18:armaduras-leves',
  categoryName: 'Armaduras Leves',
  tier: 'F',
  enhancementBonus: null,
  price: null,
  availability: null,
  description: null,
  icon: null,
  banner: null,
  slots: ['torso'],
  twoHanded: false,
  properties: [],
  weapon: null,
  armor: null,
  target: null,
  extra: {},
  packSize: null,
  effects: [],
  namedEffects: [],
  notes: [],
  contents: null,
  ...over,
});

const copy = (over: Partial<IItemSnapshot>) => ({
  itemId: 'i',
  snapshot: snapshot(over),
  refine: 0,
});
const armorOf = (base: number) => ({
  base,
  addDex: true,
  dexCap: null,
  bonus: 0,
  raw: '',
});
const clothing = copy({
  name: 'Vestimenta Comum',
  categoryKey: 't18:vestimentas-e-robes',
  armor: armorOf(10),
});
const leather = copy({ name: 'Couro', armor: armorOf(11) });
const shield = copy({ kind: 'shield', slots: ['offhand'] });
const mods = { str: 1, dex: 2, wis: 4 };
const unarmored = {
  label: 'Defesa Desarmada',
  formulas: [['wis' as const]],
};
const ac = (slots: object, rule = unarmored) =>
  computeArmorClass({ slots, mods, level: 1, unarmored: rule }).total;

test('unarmored defense: no armor and no shield; clothing is allowed', () => {
  assert.equal(ac({}), 14);
  assert.equal(ac({ torso: clothing }), 14);
  assert.equal(ac({ torso: leather }), 13);
  assert.equal(ac({ offhand: shield }), 14); // 10 + DES + shield 2
  assert.equal(
    ac({}, { ...unarmored, formulas: [['wis'], ['dex', 'wis']] as never }),
    16
  );
  // Without the class rule nothing changes.
  assert.equal(
    computeArmorClass({ slots: { torso: clothing }, mods, level: 1 }).total,
    12
  );
});

const martial = sheetOf('con', 5).combat!.martialArts!;
const weapon = (name: string, category: string, die: number) =>
  copy({
    name,
    kind: 'weapon',
    categoryKey: `t17:${category}`,
    categoryName: category,
    slots: ['hand'],
    weapon: {
      damage: { count: 1, die, abilities: [], bonus: 0, raw: '' },
      range: '1 m',
      extraRange: null,
      shots: null,
      reload: null,
    } as never,
  });
const line = (item: ReturnType<typeof weapon>) =>
  computeWeaponLine(item, {
    mods,
    proficiencyBonus: 3,
    martialArts: martial,
    offhandEmpty: true,
  })!;

test('unarmed: class die with the better of FOR and DES', () => {
  const unarmed = computeUnarmedLine({
    mods,
    proficiencyBonus: 3,
    martialDice: martial.dice,
  });
  assert.equal(unarmed.damage.expression, '1d8+2');
  assert.equal(unarmed.attack.total, 5);
});

test('body weapons take the better dice; bastão and others keep theirs', () => {
  const gloves = line(weapon('Soqueiras', 'armas-de-pugilismo', 4));
  assert.equal(gloves.damage.expression, '1d8+2');
  assert.equal(gloves.replacedDice, '1d4');
  assert.equal(gloves.attack.proficient, true);
  const strong = line(weapon('Manoplas de Adamant', 'armas-de-pugilismo', 12));
  assert.equal(strong.damage.dice, '1d12');
  const staff = line(
    weapon('Bastão de Combate de Elm', 'armas-especiais-e-hibridas', 5)
  );
  assert.equal(staff.damage.dice, '1d5');
  assert.equal(staff.attack.proficient, true);
  const boots = line(weapon('Botas Ofensivas', 'armas-de-pugilismo', 6));
  assert.equal(boots.damage.dice, '1d6');
  assert.equal(boots.attack.proficient, false);
});

const ctx = {
  kit,
  race: {},
  visible: {
    powers: new Set(kit.powers.map((p) => p.id)),
    archetypes: new Set(kit.archetypes.map((a) => a.id)),
  },
  items: [],
  isStaff: false,
};

test('the starting weapon may be declined, the clothing may not', () => {
  const picks = mergeKitDraft(
    ctx,
    {},
    {
      equipment: { main: DECLINED_GRANT },
    }
  );
  assert.equal(picks.equipment?.main, DECLINED_GRANT);
  const open = kitCreationIssues(kit, {}, picks, []).filter(
    (i) => i.step === 'equipamento'
  );
  // The clothing (with no catalog here) and the starting kit.
  assert.equal(open.length, 2);
  assert.ok(open.some((i) => i.message === 'Falta escolher: Kit inicial.'));
  assert.throws(
    () => mergeKitDraft(ctx, {}, { equipment: { armor: DECLINED_GRANT } }),
    /não disponível/
  );
});

test('a race without Chi: no die, and no technique that costs PC', () => {
  const race = {
    traits: [
      {
        description:
          'Os Tarutaru não possuem reserva utilizável de Chi. Seu total de Pontos de Chi (PC) é 0.',
      },
    ],
  };
  assert.equal(raceLacksChi(race), true);
  assert.equal(raceLacksChi({ traits: [{ description: 'Usa Chi.' }] }), false);
  assert.equal(poolDie(withoutChiDie(kit), 'energy'), null);
  const sheet = creationSheetOf({ noChi: true }, undefined);
  const judged = (ref: string) =>
    techniqueEligibility(kit, sheet, kit.powers.find((p) => p.ref === ref)!, 1)
      .eligible;
  assert.equal(judged('MON-T02'), false); // 1 PC
  assert.equal(judged('MON-T10'), true); // 0 PC
  assert.equal(judged('MON-T01'), true); // no cost
});

test('without Chi, a slot nothing can fill does not hold the level', () => {
  const costly = {
    ...kit,
    powers: kit.powers.map((p) => ({
      ...p,
      costs: [{ text: '1 PC', resource: 'pc', amount: 1 }],
    })),
  };
  const slots = (noChi: boolean) =>
    sheetPendings(costly, creationSheetOf({ noChi }, undefined)).filter(
      (p) => p.kind === 'technique'
    );
  assert.ok(slots(true).every((p) => !p.blocking));
  assert.ok(slots(false).every((p) => p.blocking));
});

const ARTS = 'mestre-das-artes-marciais';
const artsSheet = (level: number, techniques: ISheetTechnique[] = []) => ({
  level,
  race: {},
  archetype: { id: ARTS, chosenAtLevel: 3 },
  techniques,
  choices: [],
});
const idOf = (ref: string) => kit.powers.find((p) => p.ref === ref)!.id;
const filled = (slotLevel: number, ref: string, option?: string) => ({
  slotLevel,
  powerId: idOf(ref),
  acquiredAtLevel: slotLevel,
  ...(option ? { option } : {}),
});

test('Conhecimento Marcial: two general slots, only for its archetype', () => {
  const at = (level: number, id?: string) =>
    slotLevels(kit, level, id).filter((l) => l === 10).length;
  assert.equal(at(9, ARTS), 0);
  assert.equal(at(10, ARTS), 2);
  assert.equal(at(20, 'peso-pena'), 0);
  assert.equal(at(20), 0);
  assert.equal(slotLevels(kit, 20, ARTS).length, 11);
  assert.equal(slotLevels(kit, 20).length, 9);
  assert.equal(openSlots(kit, artsSheet(10)).filter((l) => l === 10).length, 2);
  // General only, up to the slot's level.
  const sheet = artsSheet(20);
  const catalog = techniqueCatalog(kit, sheet, 10);
  assert.ok(
    catalog
      .filter((t) => t.power.origin === 'exclusive')
      .every((t) => !t.eligible)
  );
  assert.ok(catalog.some((t) => t.power.origin === 'general' && t.eligible));
  const two = artsSheet(10, [filled(10, 'MON-T01'), filled(10, 'MON-T10')]);
  assert.deepEqual(validateTechniques(kit, two), []);
});

test('reopening the level of the archetype takes its slots along', () => {
  const taken: IKitState = {
    ...state('con', 10),
    archetypeSlug: ARTS,
    picks: {
      choices: choices('con'),
      techniques: [filled(1, 'MON-T01'), filled(10, 'MON-T10')],
    },
  };
  const lock = {
    level: 10,
    undo: {
      talentKeys: [],
      attributePoints: {},
      spellIds: [],
      archetypeFeatures: [],
      kit: {
        archetype: { id: ARTS, retrainClosedBefore: false },
        added: [],
        removed: [],
        choices: [],
      },
    },
  } as never;
  assert.deepEqual(
    undoKitLock(kit, taken, lock).picks.techniques?.map((t) => t.slotLevel),
    [1]
  );
});

test('Treinamento Monástico: proficiency, never its own specialization', () => {
  const set = kit.choiceSets.find((c) => c.id === 'treinamento-monastico')!;
  const option = set.options.find((o) => o.name === 'Atletismo')!.id;
  const grants = (level: number, techniques: ISheetTechnique[]) =>
    sheetProficiencies(kit, {
      level,
      race: {},
      techniques,
      choices: [],
    });
  const picked = grants(1, [filled(1, 'MON-T46', option)]);
  const origins = skillGrantOrigins(picked, 'Atletismo');
  assert.equal(origins.length, 1);
  const level = (entry?: Parameters<typeof sourcesWithGrants>[0]) =>
    proficiencyLevel({
      proficiencySources: sourcesWithGrants(entry, origins),
    });
  assert.equal(level(undefined), 1);
  assert.equal(level({ proficient: true }), 2);
  assert.equal(
    sourceCaption(sourcesWithGrants(undefined, origins)),
    'Técnica · Treinamento Monástico'
  );
  // A pick with no slot (level reopened) or swapped out leaves nothing
  // beyond what the class itself gives.
  const learned = (...args: Parameters<typeof grants>) =>
    grants(...args).filter((g) => !g.base);
  assert.equal(learned(9, [filled(11, 'MON-T46', option)]).length, 0);
  assert.equal(learned(1, [filled(1, 'MON-T01')]).length, 0);
});

test('size requirements: locked when stated, staff when not', () => {
  const judged = (id: string, size?: string) =>
    archetypeEligibility(
      kit,
      { level: 3, race: { size }, techniques: [], choices: [] },
      kit.archetypes.find((a) => a.id === id)!
    );
  assert.equal(judged('peso-pena', 'Pequeno').eligible, true);
  assert.equal(judged('peso-pena', 'Médio').eligible, false);
  assert.equal(judged('peso-pesado', 'Grande — 2×2 quadrados').eligible, true);
  assert.equal(judged('peso-pesado', 'Médio').eligible, false);
  for (const size of [undefined, 'Pequeno ou Médio']) {
    const unknown = judged('peso-pesado', size);
    assert.equal(unknown.eligible, true);
    assert.ok(unknown.notes.includes(SIZE_UNKNOWN_NOTE));
  }
  // Held: it only warns.
  const held = (size?: string) =>
    sizeWarnings(kit, {
      level: 3,
      race: { size },
      archetype: { id: 'peso-pena', chosenAtLevel: 3 },
      techniques: [],
      choices: [],
    });
  assert.equal(held('Pequeno').length, 0);
  assert.equal(held('Médio').length, 1);
  assert.equal(held().length, 1);
});

test('the size is the sub-race one, never guessed', () => {
  const race = {
    size: 'Médio',
    subraces: [{ slug: 'a', size: 'Grande' }, { slug: 'b' }],
  };
  assert.equal(raceSizeOf(race, { subrace: 'a' }), 'Grande');
  assert.equal(raceSizeOf(race, { subrace: 'b' }), 'Médio');
  assert.equal(raceSizeOf(race), undefined);
  assert.equal(raceSizeOf({ size: 'Pequeno' }), 'Pequeno');
});

test('a DC of FOR or DES gives both numbers', () => {
  const dc = (str: number, dex: number) =>
    sheetOf('con', 5, {
      archetype: { slug: 'pacificador' },
      playerStats: { str: { modifier: str }, dex: { modifier: dex } },
    }).archetype?.dc;
  assert.equal(dc(1, 3), '12, com Força, ou 14, com Destreza');
  assert.equal(dc(2, 2), '13, com Força ou Destreza');
});

/** Levels 3 and 10 sealed, the second one filling both general slots. */
const sealedArts = () => {
  const seal = (from: IKitState, level: number, extra: object) => {
    const sealed = sealKitLevel(sealCtx(level), from, {
      hp: { mode: 'fixed' },
      energy: { mode: 'fixed' },
      ...extra,
    });
    const lock = { ...sealed.lock } as ILevelLock;
    return { ...sealed.state, level, locks: [...sealed.state.locks, lock] };
  };
  const third = seal(state('con', 2), 3, {
    archetypeId: ARTS,
    choices: ['impacto', 'precisao', 'guarda'].map((optionId) => ({
      setId: 'estilos-marciais',
      optionId,
    })),
  });
  return seal({ ...third, level: 9 }, 10, {
    techniques: [
      { slotLevel: 10, powerId: idOf('MON-T01') },
      { slotLevel: 10, powerId: idOf('MON-T10') },
    ],
  });
};
const sealCtx = (level: number, isEdit = false): IKitSealContext => ({
  kit,
  race: {},
  level,
  visible: ctx.visible,
  talentOptions: [],
  rolls: {},
  isStaff: true,
  isEdit,
});

/** The staff edit of level 3, as `editKitLevel` runs it. */
const editThird = (from: IKitState, archetypeId?: string) => {
  const lock = from.locks.find((l) => l.level === 3)!;
  const { undone, replay } = openSealedLevel(kit, from, lock);
  const sealed = sealKitLevel(sealCtx(3, true), undone, {
    hp: { mode: 'fixed' },
    energy: { mode: 'fixed' },
    ...(archetypeId ? { archetypeId } : {}),
  });
  return replay(sealed.state, sealed.lock.undo.kit);
};
const generalOf = (picks: IKitState['picks']) =>
  (picks.techniques ?? []).filter((t) => t.slotLevel === 10).length;

test('editing the archetype level keeps the general slots it gives', () => {
  const from = sealedArts();
  assert.equal(generalOf(from.picks), 2);
  const kept = editThird(from, ARTS);
  assert.equal(generalOf(kept.picks), 2);
  assert.equal(
    kept.locks.find((l) => l.level === 10)?.undo.kit?.added.length,
    2
  );
});

test('an edit to an archetype without those slots takes them off', () => {
  for (const next of ['peso-pena', undefined]) {
    const changed = editThird(sealedArts(), next);
    assert.equal(generalOf(changed.picks), 0);
    const tenth = changed.locks.find((l) => l.level === 10)!;
    assert.deepEqual(tenth.undo.kit?.added, []);
    assert.deepEqual(tenth.choices.kit?.techniques, []);
  }
});

const SET = 'maestrias-do-arsenal';
const armsSheet = (level: number) => ({
  level,
  race: {},
  archetype: { id: 'mestre-das-armas-marciais', chosenAtLevel: 3 },
  techniques: [],
  choices: ['soqueiras', 'garras'].map((optionId) => ({
    setId: SET,
    optionId,
  })),
});
const mastery = () =>
  kit.choiceSets.find((c) => c.id === 'arma-da-maestria-especializada')!;

test('what the level teaches is derived, never stored', () => {
  const count = (sheet: ReturnType<typeof armsSheet>, set: string) =>
    heldChoices(kit, sheet).filter((c) => c.setId === set).length;
  assert.equal(count(armsSheet(9), SET), 2);
  assert.equal(count(armsSheet(10), SET), 5);
  assert.equal(armsSheet(10).choices.length, 2);
  assert.equal(
    count({ ...armsSheet(10), archetype: undefined } as never, SET),
    2
  );
  assert.equal(
    heldChoices(kit, artsSheet(10)).filter(
      (c) => c.setId === 'estilos-marciais'
    ).length,
    5
  );
  // The quota still counts only what was picked.
  const due = dueChoices(kit, armsSheet(10)).find((c) => c.set.id === SET)!;
  assert.equal(due.missing, 0);
});

test('Maestria Especializada only takes a mastered weapon', () => {
  assert.equal(optionError(kit, armsSheet(5), mastery(), 'garras'), null);
  assert.match(
    optionError(kit, armsSheet(5), mastery(), 'bastao')!,
    /Ainda não dominada/
  );
  assert.equal(optionError(kit, armsSheet(10), mastery(), 'bastao'), null);
  const power = kit.powers.find((p) => p.ref === 'MON-T94')!;
  const bare = { ...armsSheet(5), choices: [] };
  const judged = techniqueEligibility(kit, bare, power, 5);
  assert.equal(judged.eligible, false);
  // The masteries of the same flow unlock it on screen.
  const state = {
    powerId: power.id,
    reasons: judged.reasons,
    options: optionStates(kit, bare, mastery()),
  };
  const drafted = judgeTechnique(state as never, power as never, [], [], {
    [SET]: ['bastao'],
  });
  assert.deepEqual(drafted.reasons, []);
  assert.deepEqual(
    drafted.options?.filter((o) => !o.locked).map((o) => o.id),
    ['bastao']
  );
});

const MASTER = 'mestre-das-armas-marciais';
const playerCtx = (level: number): IKitSealContext => ({
  ...sealCtx(level),
  isStaff: false,
  visible: {
    powers: new Set(kit.powers.map((p) => p.id)),
    archetypes: new Set(kit.archetypes.map((a) => a.id)),
  },
});
const ATHLETICS = kit.choiceSets
  .find((c) => c.id === 'treinamento-monastico')!
  .options.find((o) => o.name === 'Atletismo')!.id;
const retrainToMastery = (weapon: string) => ({
  archetypeId: MASTER,
  retrain: [
    { slotLevel: 1, powerId: idOf('MON-T94'), option: weapon },
    { slotLevel: 1, powerId: idOf('MON-T46'), option: ATHLETICS },
    { slotLevel: 2, powerId: idOf('MON-T10') },
  ],
  choices: ['soqueiras', 'garras'].map((optionId) => ({
    setId: SET,
    optionId,
  })),
});
const beforeMastery = (level: number): IKitState => ({
  ...state('con', level),
  picks: {
    choices: choices('con'),
    techniques: [
      filled(1, 'MON-T01'),
      filled(1, 'MON-T46', ATHLETICS),
      filled(2, 'MON-T10'),
    ],
  },
});
const sealThird = (weapon: string) =>
  sealKitLevel(playerCtx(3), beforeMastery(2), {
    hp: { mode: 'fixed' },
    energy: { mode: 'fixed' },
    ...retrainToMastery(weapon),
  });
const masteryOf = (picks: IKitState['picks']) =>
  picks.techniques?.find((t) => t.powerId === idOf('MON-T94'))?.option;
const byPower = (picks: IKitState['picks']) =>
  [...(picks.techniques ?? [])].sort((a, b) =>
    a.powerId.localeCompare(b.powerId)
  );

test('level up: the retraining sees the masteries marked with it', () => {
  const sealed = sealThird('garras');
  assert.equal(masteryOf(sealed.state.picks), 'garras');
  const lock = { ...sealed.lock } as ILevelLock;
  const undone = undoKitLock(kit, { ...sealed.state, locks: [lock] }, lock);
  assert.deepEqual(byPower(undone.picks), byPower(beforeMastery(2).picks));
  assert.deepEqual(undone.picks.choices, choices('con'));
  assert.throws(() => sealThird('bastao'), /Ainda não dominada/);
});

test('late archetype: the retraining sees the masteries marked with it', () => {
  const from: IKitState = {
    ...beforeMastery(3),
    locks: [
      {
        level: 3,
        status: 'sealed',
        choices: { kit: { hp: { mode: 'fixed' } } },
        undo: { talentKeys: [], attributePoints: {} },
      } as unknown as ILevelLock,
    ],
  };
  const late = (weapon: string) =>
    takeLateArchetype(
      kit,
      from,
      {},
      playerCtx(3).visible,
      retrainToMastery(weapon)
    );
  const taken = late('garras');
  assert.equal(masteryOf(taken.picks), 'garras');
  const undone = undoKitLock(kit, taken, taken.locks[0]);
  assert.deepEqual(byPower(undone.picks), byPower(from.picks));
  assert.deepEqual(undone.picks.choices, choices('con'));
  assert.throws(() => late('bastao'), /Ainda não dominada/);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, error);
  }
}
console.log(`${tests.length - failed} passed`);
if (failed) process.exit(1);
