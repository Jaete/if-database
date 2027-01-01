/**
 * Level-up of a class 2.0, through the services. No database: the model calls
 * are replaced by fakes over one in-memory sheet.
 * `npx tsx __tests__/levelUpKit.test.ts`
 */
import assert from 'node:assert/strict';
import CharacterClassModel from '../db/classes/classes';
import DeificOrderModel from '../db/deificOrders/deificOrders';
import DeityModel from '../db/deities/deities';
import DomainModel from '../db/domains/domains';
import SpellModel from '../db/spells/spells';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import EnergyRollModel from '../db/playerProgress/energyRolls';
import HpRollModel from '../db/playerProgress/hpRolls';
import ManaRollModel from '../db/playerProgress/manaRolls';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import PlayerModel from '../db/players/players';
import { redactPlayer } from '../db/players/redact';
import { getPlayerById } from '../services/player.service';
import { applyKitConPools } from '../services/kitConPools';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import TalentModel from '../db/talents/talents';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type { IClassKit } from '../db/classes/classKit.d';
import type {
  IKitLevelPlan,
  IKitSealChoices,
  ILevelLock,
} from '../lib/levelUp';
import { staffClassPicks } from '../services/levelUpKit.service';
import {
  answerKitPicks,
  chooseLateArchetype,
  getKitPending,
  getKitStaffOptions,
} from '../services/levelUpKit.service';
import { initialDraft, reconcileDraft } from '../lib/kitDraft';
import {
  conEditPools,
  rebalancePools,
  shiftEnergyMax,
  takeLateArchetype,
  type IKitState,
} from '../lib/levelUpKit';
import { retrain } from '../lib/classRules';
import {
  editSealedLevel,
  getLevelPlan,
  getSealedPlan,
  reopenLevel,
  rollEnergy,
  rollHp,
  rollMana,
  sealLevel,
} from '../services/levelUp.service';
import { xpToNext } from '../lib/xp';
import { convertedGain } from '../lib/classRules/hp';
import { kit as fixture } from './fixtures/classRules/kit';

type Doc = Record<string, unknown>;

const KIT_ID = 'a'.repeat(24);
const PLAYER_ID = 'c'.repeat(24);

const kit: IClassKit = structuredClone(fixture);
kit.energyDie = 'd8 (Chi)';
kit.choiceSets.push({
  status: 'draft',
  pending: [],
  id: 'familias-de-armas',
  name: 'Famílias',
  picks: [{ level: 1, count: 1 }],
  freeText: true,
  options: [],
});
kit.powers.find((p) => p.id === 'geral-9')!.status = 'reserved';
const klass = { _id: KIT_ID, name: 'Teste', edition: 2, kit };

let sheet: Doc;
let clock = 0;
const reset = (over: Doc = {}) => {
  sheet = {
    _id: PLAYER_ID,
    name: 'zz-test',
    classId: KIT_ID,
    level: 1,
    experience: { current: 1_000_000 },
    playerStats: {
      str: { base: 14, total: 14 },
      con: { base: 14, total: 14 },
    },
    combat: { hp: { value: 12 } },
    chi: { current: 10, max: 10 },
    proficiencyBonus: 2,
    classPicks: {
      choices: [{ setId: 'familias-de-armas', optionId: 'Espadas' }],
      techniques: [
        { slotLevel: 1, powerId: 'geral-0', acquiredAtLevel: 1 },
        { slotLevel: 1, powerId: 'geral-1', acquiredAtLevel: 1 },
      ],
    },
    updatedAt: new Date(++clock),
    ...over,
  };
  rolls.hp.clear();
  rolls.energy.clear();
  rolls.mana.clear();
};

const query = (value: unknown) => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  lean: async () => structuredClone(value),
});
const fake = (model: object, method: string, fn: unknown) =>
  Object.assign(model, { [method]: fn });

fake(CharacterClassModel, 'findById', () => query(klass));
fake(ItemCategoryModel, 'find', () =>
  query([{ name: 'Espadas' }, { name: 'Machados' }, { name: 'Espadas' }])
);
fake(TalentModel, 'find', () =>
  query([
    { slug: 'alerta', name: 'Alerta', description: 'd' },
    { slug: 'vigor', name: 'Vigor', description: 'd' },
  ])
);
fake(TalentGrantModel, 'find', () => query([]));
fake(PlayerModel, 'findById', () => query(sheet));
fake(PlayerModel, 'updateOne', async (filter: Doc) => {
  if (filter.level !== sheet.level) return { matchedCount: 0 };
  sheet.updatedAt = new Date(++clock);
  return { matchedCount: 1 };
});
fake(PlayerModel, 'findOneAndUpdate', (filter: Doc, update: { $set: Doc }) => {
  const at = filter.updatedAt as Date | undefined;
  if (at && at.getTime() !== (sheet.updatedAt as Date).getTime()) {
    return query(null);
  }
  for (const [path, value] of Object.entries(update.$set)) {
    const keys = path.split('.');
    let node = sheet;
    for (const key of keys.slice(0, -1)) {
      node = (node[key] ??= {}) as Doc;
    }
    node[keys.at(-1)!] = structuredClone(value);
  }
  sheet.updatedAt = new Date(++clock);
  return query(sheet);
});

const rolls = {
  hp: new Map<number, Doc>(),
  energy: new Map<number, Doc>(),
  mana: new Map<number, Doc>(),
};
for (const [model, store] of [
  [HpRollModel, rolls.hp],
  [EnergyRollModel, rolls.energy],
  [ManaRollModel, rolls.mana],
] as const) {
  fake(model, 'init', async () => {});
  fake(model, 'findOne', (f: { level: number }) =>
    query(store.get(f.level) ?? null)
  );
  fake(model, 'deleteOne', async () => ({}));
  fake(model, 'create', async (doc: Doc) => {
    store.set(doc.level as number, doc);
    return doc;
  });
}
fake(PlayerEventModel, 'create', async () => ({ _id: 'e' }));
fake(PlayerEventModel, 'deleteOne', async () => ({}));
fake(PlayerEventModel, 'updateOne', async () => ({}));
fake(SheetAuditModel, 'findOne', () => query(null));
fake(SheetAuditModel, 'findOneAndUpdate', () => query(null));
fake(SheetAuditModel, 'create', async () => ({}));

const owner = {
  username: 'dono',
  forumUserId: 7,
  isStaff: false,
  isOwner: true,
};
const admin = {
  username: 'staff',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};

const published = () => (kit.status = 'published');
const locks = () => (sheet.levelLocks ?? []) as ILevelLock[];
const picks = () =>
  sheet.classPicks as {
    techniques: { slotLevel: number; powerId: string }[];
    choices: { setId: string; optionId: string }[];
    archetypeChosenAtLevel?: number;
    retrainClosed?: boolean;
  };
const hp = () => (sheet.combat as { hp: { value: number } }).hp.value;
const chi = () => sheet.chi as { current: number; max: number };
const tech = (slotLevel: number, powerId: string) => ({ slotLevel, powerId });
const fixed: Pick<IKitSealChoices, 'hp' | 'energy'> = {
  hp: { mode: 'fixed' },
  energy: { mode: 'fixed' },
};
const elements = [
  { setId: 'elementos', optionId: 'fogo' },
  { setId: 'elementos', optionId: 'agua' },
];
const seal = (choices: Partial<IKitSealChoices>, actor = owner) =>
  sealLevel(PLAYER_ID, { ...fixed, ...choices }, actor);
const refused = (fn: () => Promise<unknown>, message: RegExp) =>
  assert.rejects(fn, (e: Error) => {
    assert.match(e.message, message);
    return true;
  });

let passed = 0;
const test = async (name: string, fn: () => unknown) => {
  try {
    reset();
    published();
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

async function main() {
  await test('a player cannot use an unfinished class', async () => {
    kit.status = 'draft';
    await refused(() => getLevelPlan(PLAYER_ID, owner), /reformulação/);
    await refused(() => seal({ techniques: [] }), /reformulação/);
    await refused(() => rollHp(PLAYER_ID, owner), /reformulação/);
    assert.equal(await getKitPending(PLAYER_ID, owner), null);
    await getLevelPlan(PLAYER_ID, admin);
  });

  await test('plan: slots, pools, nothing reserved', async () => {
    const plan = (await getLevelPlan(
      PLAYER_ID,
      owner
    )) as unknown as IKitLevelPlan;
    assert.equal(plan.edition, 2);
    assert.deepEqual(plan.techniques.openSlots, [2]);
    assert.deepEqual([plan.hp.die, plan.hp.fixed], [10, 5]);
    assert.deepEqual([plan.energy!.die, plan.energy!.fixed], [8, 4]);
    assert.equal(plan.universal, null);
    assert.equal(plan.archetype, null);
    assert.doesNotMatch(JSON.stringify(plan), /geral-9/);
  });

  await test('the level technique is mandatory and checked', async () => {
    await refused(() => seal({}), /técnica do nível 2/);
    await refused(
      () => seal({ techniques: [tech(2, 'geral-0')] }),
      /Já escolhida/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'geral-9')] }),
      /^Técnica inexistente/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'avancada')] }),
      /Requer nível 11/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'geral-2'), tech(2, 'geral-3')] }),
      /vaga/
    );
    assert.equal(sheet.level, 1);
  });

  await test('half gains, CON mod, spent Chi stays spent', async () => {
    chi().current = 4;
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(sheet.level, 2);
    assert.equal(hp(), 12 + 5 + 2);
    assert.deepEqual(chi(), { max: 16, current: 4 });
    assert.equal(
      (sheet.experience as { current: number }).current,
      1_000_000 - xpToNext(1)!
    );
  });

  await test('missing pools start from the whole table', async () => {
    delete sheet.chi;
    sheet.combat = {};
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(hp(), 12 + 7);
    // A first reserve starts full.
    assert.deepEqual(chi(), { max: 16, current: 16 });
  });

  await test('one server roll per level and pool, then it binds', async () => {
    const first = await rollHp(PLAYER_ID, owner);
    const again = await rollHp(PLAYER_ID, owner);
    assert.equal(again.rollId, first.rollId);
    const energy = await rollEnergy(PLAYER_ID, owner);
    assert.equal(energy.die, 8);
    await refused(
      () => seal({ techniques: [tech(2, 'geral-2')] }),
      /definitivo/
    );
    await seal({
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
      energy: { mode: 'roll' },
    });
    assert.equal(hp(), 12 + first.result + 2);
    assert.deepEqual(chi(), { max: 10 + energy.result + 2, current: 10 });
  });

  await test('archetype deferrable; taken at 3 with choices', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await refused(
      () => seal({ archetypeId: 'livre' }),
      /Elementos: falta escolher 2/
    );
    await seal({});
    assert.equal(sheet.level, 3);
    assert.equal(sheet.archetype, null);
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    await seal({
      archetypeId: 'livre',
      choices: elements,
      retrain: [tech(1, 'geral-0'), tech(1, 'exclusiva'), tech(2, 'geral-2')],
    });
    assert.deepEqual(sheet.archetype, { slug: 'livre' });
    assert.equal(picks().archetypeChosenAtLevel, 3);
    assert.equal(picks().retrainClosed, true);
    assert.ok(picks().techniques.some((t) => t.powerId === 'exclusiva'));

    // Reopening brings the old technique and the retraining right back.
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(sheet.level, 2);
    assert.equal(sheet.archetype, null);
    assert.equal(picks().retrainClosed, undefined);
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1', 'geral-2']
    );
    assert.equal(picks().choices.length, 1);
    assert.equal(hp(), 12 + 7);
    assert.deepEqual(chi(), { max: 16, current: 10 });
  });

  await test('late archetype: one write, owner only, undoable', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    const body = () => ({
      archetypeId: 'livre',
      choices: elements,
      updatedAt: sheet.updatedAt,
    });
    await refused(
      () => chooseLateArchetype(PLAYER_ID, body(), admin),
      /modo de edição/
    );
    await refused(
      () =>
        chooseLateArchetype(
          PLAYER_ID,
          { ...body(), updatedAt: new Date(0) },
          owner
        ),
      /mudou/
    );
    await refused(
      () => chooseLateArchetype(PLAYER_ID, { ...body(), choices: [] }, owner),
      /Elementos/
    );
    assert.equal(sheet.archetype, null);
    const before = [hp(), chi().max];
    await chooseLateArchetype(PLAYER_ID, body(), owner);
    assert.deepEqual(sheet.archetype, { slug: 'livre' });
    assert.equal(picks().retrainClosed, true);
    assert.deepEqual([hp(), chi().max], before);
    assert.equal(locks()[1].choices.kit?.archetypeId, 'livre');
    await refused(
      () => chooseLateArchetype(PLAYER_ID, body(), owner),
      /já foi escolhido/
    );
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(sheet.archetype, null);
    assert.equal(picks().choices.length, 1);
    assert.equal(picks().retrainClosed, undefined);
  });

  await test('level 4: attributes and talent, CON retroactive', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await refused(() => seal({}), /2 pontos/);
    await refused(() => seal({ attributes: { con: 2 } }), /1 talento/);
    const [beforeHp, beforeChi] = [hp(), chi().max];
    chi().current = 1;
    await seal({ attributes: { con: 2 }, talentKeys: ['alerta'] });
    // CON 14 → 16: +1 on levels 1 to 3, plus the new level with +3.
    assert.equal(hp(), beforeHp + 3 + 8);
    assert.deepEqual(chi(), { max: beforeChi + 3 + 7, current: 1 });
    assert.equal((sheet.talents as unknown[]).length, 1);
    assert.equal(sheet.talentMilestones, undefined);

    await reopenLevel(PLAYER_ID, 4, 'teste', admin);
    assert.deepEqual([hp(), chi().max], [beforeHp, beforeChi]);
    assert.equal(chi().current, 1);
    assert.equal((sheet.talents as unknown[]).length, 0);
  });

  await test('a manual staff adjustment survives the reopen', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    (sheet.combat as { hp: { value: number } }).hp.value += 10;
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.equal(hp(), 22);
  });

  await test('staff edit of an earlier level keeps later picks', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
    await seal({ techniques: [tech(5, 'geral-3')] });
    const before = [hp(), chi().max];
    await editSealedLevel(
      PLAYER_ID,
      2,
      { ...fixed, techniques: [tech(2, 'geral-4')] },
      'troca',
      admin
    );
    assert.equal(sheet.level, 5);
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1', 'geral-3', 'geral-4']
    );
    assert.deepEqual([hp(), chi().max], before);
    assert.equal(locks().length, 4);
  });

  await test('pending picks: the owner answers under the rules', async () => {
    Object.assign(sheet, { level: 2, classPicks: {} });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.techniques.openSlots, [1, 1, 2]);
    assert.equal(pending!.choices[0].options.length, 2);
    await refused(
      () =>
        answerKitPicks(
          PLAYER_ID,
          {
            choices: [{ setId: 'familias-de-armas', optionId: 'Colher' }],
          },
          owner
        ),
      /inexistente/
    );
    await answerKitPicks(
      PLAYER_ID,
      {
        choices: [{ setId: 'familias-de-armas', optionId: 'Machados' }],
        techniques: [tech(1, 'geral-0')],
      },
      owner
    );
    assert.equal(picks().techniques.length, 1);
  });

  await test('staff picks: no rule, only existing pieces', () => {
    const stored = staffClassPicks(kit, {
      techniques: [tech(2, 'avancada')],
      choices: [{ setId: 'elementos', optionId: 'fogo' }],
      retrainClosed: true,
    });
    assert.equal(stored!.techniques![0].powerId, 'avancada');
    assert.throws(
      () => staffClassPicks(kit, { techniques: [tech(1, 'nada')] }),
      /inexistente/
    );
  });

  await test('raw picks in the locks never leave a public read', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const open = redactPlayer({ levelLocks: locks() }, false);
    assert.doesNotMatch(JSON.stringify(open), /powerId|"kit"/);
    const staff = redactPlayer({ levelLocks: locks() }, true);
    assert.match(JSON.stringify(staff), /"kit"/);
  });

  // ── Editing a level a retraining rewrote ──

  /** Never more techniques in a slot level than the table has slots. */
  const oneEachSlot = () => {
    const count = new Map<number, number>();
    for (const t of picks().techniques) {
      count.set(t.slotLevel, (count.get(t.slotLevel) ?? 0) + 1);
    }
    for (const [level, n] of count) {
      assert.ok(n <= (level === 1 ? 2 : 1), `${n} na vaga ${level}`);
    }
  };
  const held = () =>
    picks()
      .techniques.map((t) => `${t.slotLevel}:${t.powerId}`)
      .sort();
  const stored = (level: number) =>
    locks().find((l) => l.level === level)!.choices.kit!;
  const edit = (level: number, choices: IKitSealChoices) =>
    editSealedLevel(PLAYER_ID, level, choices, 'ajuste', admin);
  const retrained = [
    tech(1, 'geral-0'),
    tech(1, 'geral-1'),
    tech(2, 'exclusiva'),
  ];

  await test('edit of a level whose technique was retrained', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({ archetypeId: 'livre', choices: elements, retrain: retrained });
    const after = held();

    // Same choices again: the retraining stays.
    await edit(2, stored(2));
    oneEachSlot();
    assert.deepEqual(held(), after);

    // Another technique: the staff's takes the slot.
    await edit(2, { ...fixed, techniques: [tech(2, 'geral-4')] });
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);

    // The retraining level no longer brings the old replacement back.
    await edit(3, stored(3));
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);

    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1']);
  });

  await test('edit of a level that took a late archetype', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
    await seal({ techniques: [tech(5, 'geral-4')] });
    await chooseLateArchetype(
      PLAYER_ID,
      {
        archetypeId: 'livre',
        choices: elements,
        retrain: [...retrained, tech(5, 'geral-6')],
        updatedAt: sheet.updatedAt,
      },
      owner
    );
    const after = held();
    oneEachSlot();

    await edit(5, stored(5));
    oneEachSlot();
    assert.deepEqual(held(), after);
    assert.equal(picks().archetypeChosenAtLevel, 5);

    await edit(2, stored(2));
    oneEachSlot();
    assert.deepEqual(held(), after);

    await reopenLevel(PLAYER_ID, 5, 'teste', admin);
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-2']);
  });

  // ── CON changed by the staff edit ──

  const conEdit = async (total: number, extra: Doc = {}) => {
    const data: Doc = {
      playerStats: {
        ...(sheet.playerStats as Doc),
        con: { base: total, total },
      },
      ...extra,
    };
    await applyKitConPools(sheet, data);
    Object.assign(sheet, structuredClone(data), {
      updatedAt: new Date(++clock),
    });
    return data;
  };

  await test('staff CON change is retroactive on HP and Chi', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    chi().current = 6;
    const [beforeHp, beforeMax] = [hp(), chi().max];
    // CON 14 → 20: +3 on each of the two levels.
    await conEdit(20);
    assert.equal(hp(), beforeHp + 6);
    assert.deepEqual(chi(), { max: beforeMax + 6, current: 6 });

    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.equal(hp(), 12 + 3);
    assert.equal(chi().max, 10 + 3);
  });

  await test('a manual adjustment and a typed value survive', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    (sheet.combat as { hp: { value: number } }).hp.value += 10;
    const adjusted = hp();
    await conEdit(16);
    assert.equal(hp(), adjusted + 2);

    await conEdit(20, {
      combat: { hp: { value: 50 } },
      chi: { max: 40, current: chi().current },
    });
    assert.equal(hp(), 50);
    assert.equal(chi().max, 40);

    // An echo of the stored values is not typing.
    await conEdit(14, {
      combat: structuredClone(sheet.combat),
      chi: { ...chi() },
    });
    assert.equal(hp(), 50 - 6);
    assert.equal(chi().max, 34);
  });

  // ── Rolls, staff mode, spent Chi ──

  await test('a roll made while a half is sealed stops the seal', async () => {
    const find = HpRollModel.findOne;
    let rolled = false;
    // The roll lands right after the seal looked for one.
    fake(HpRollModel, 'findOne', (f: { level: number }) => {
      const seen = query(rolls.hp.get(f.level) ?? null);
      if (rolled) return seen;
      rolled = true;
      return {
        lean: async () => {
          await rollHp(PLAYER_ID, owner);
          return null;
        },
      };
    });
    try {
      await refused(
        () => seal({ techniques: [tech(2, 'geral-2')] }),
        /mudou|não pôde|outro/i
      );
      assert.equal(sheet.level, 1);
    } finally {
      Object.assign(HpRollModel, { findOne: find });
    }
  });

  await test('staff may swap half and roll when editing', async () => {
    await rollHp(PLAYER_ID, owner);
    await seal({ techniques: [tech(2, 'geral-2')], hp: { mode: 'roll' } });
    const base = () => locks()[0].hp.base;
    const result = base();
    await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
    assert.equal(base(), 5);
    assert.equal(hp(), 12 + 5 + 2);
    await edit(2, {
      ...fixed,
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
    });
    assert.equal(base(), result);
  });

  await test('reopening and sealing again returns no spent Chi', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    chi().current = 1;
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(chi().current, 1);
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(chi().current, 1);
    await seal({});
    assert.equal(chi().current, 1);
  });

  await test('a technique that left the class can be swapped', async () => {
    const gone = { ...tech(1, 'sumiu'), acquiredAtLevel: 1 };
    const kept = { ...tech(2, 'geral-2'), acquiredAtLevel: 2 };
    Object.assign(sheet, {
      level: 2,
      classPicks: { techniques: [gone, kept], choices: [] },
    });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.gone, [1]);
    assert.deepEqual(pending!.techniques.openSlots, [1, 1]);
    // A pick for another level leaves it where it was.
    await refused(
      () =>
        answerKitPicks(PLAYER_ID, { techniques: [tech(2, 'geral-3')] }, owner),
      /vaga de técnica livre/
    );
    await answerKitPicks(
      PLAYER_ID,
      { techniques: [tech(1, 'geral-0')] },
      owner
    );
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-2']
    );
  });

  await test('a staff edit rolls the die of its own level', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await refused(() => rollHp(PLAYER_ID, owner, 2), /autorizado/);
    await refused(() => rollHp(PLAYER_ID, admin, 3), /não está selado/);
    const rolled = await rollHp(PLAYER_ID, admin, 2);
    await rollEnergy(PLAYER_ID, admin, 2);
    assert.deepEqual([...rolls.hp.keys()], [2]);
    assert.deepEqual([...rolls.energy.keys()], [2]);
    await edit(2, {
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
      energy: { mode: 'roll' },
    });
    assert.equal(locks()[0].hp.base, rolled.result);
  });

  await test('a reserved technique frees its slot for the owner', async () => {
    const kept = { ...tech(1, 'geral-9'), acquiredAtLevel: 1 };
    Object.assign(sheet, { classPicks: { techniques: [kept], choices: [] } });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.gone, [1]);
    await answerKitPicks(
      PLAYER_ID,
      { techniques: [tech(1, 'geral-0'), tech(1, 'geral-1')] },
      owner
    );
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1']
    );
  });

  await test('retraining does not judge again what stayed', async () => {
    const tech0 = (slotLevel: number, powerId: string) => ({
      slotLevel,
      powerId,
      acquiredAtLevel: slotLevel,
    });
    // Staff placement against the rules: the power asks for a higher level.
    const high = kit.powers.find((p) => p.id === 'geral-8')!;
    const before = high.level;
    high.level = 9;
    try {
      const sheetOf = {
        level: 3,
        race: {},
        archetype: { id: kit.archetypes[0].id, chosenAtLevel: 3 },
        techniques: [tech0(1, 'geral-8'), tech0(1, 'geral-0')],
        choices: [],
      };
      const same = retrain(kit, sheetOf, [
        tech(1, 'geral-8'),
        tech(1, 'geral-1'),
      ]);
      assert.ok(same.ok, JSON.stringify(same));
      // The same technique is still no new choice for the player.
      const added = retrain(kit, sheetOf, [
        tech(1, 'geral-8'),
        tech(1, 'geral-8'),
      ]);
      assert.ok(!added.ok);
      const moved = retrain(
        kit,
        {
          ...sheetOf,
          techniques: [tech0(1, 'geral-8'), tech0(2, 'geral-0')],
        },
        [tech(1, 'geral-1'), tech(2, 'geral-8')]
      );
      assert.ok(!moved.ok);
    } finally {
      high.level = before;
    }
  });

  await test('retraining with a removed technique on the sheet', async () => {
    for (const lost of ['sumiu', 'geral-9']) {
      reset({
        level: 3,
        classPicks: {
          techniques: [
            { ...tech(1, lost), acquiredAtLevel: 1 },
            { ...tech(1, 'geral-1'), acquiredAtLevel: 1 },
          ],
          choices: [],
        },
      });
      const pending = await getKitPending(PLAYER_ID, owner);
      assert.equal(pending!.techniques.current.length, 1);
      await chooseLateArchetype(
        PLAYER_ID,
        {
          archetypeId: 'livre',
          choices: elements,
          retrain: [tech(1, 'geral-4')],
          updatedAt: sheet.updatedAt,
        },
        owner
      );
      assert.deepEqual(
        picks()
          .techniques.map((t) => t.powerId)
          .sort(),
        ['geral-4', lost].sort()
      );
    }
  });

  await test('a staff save passes what the sheet already holds', () => {
    const stored = {
      techniques: [{ ...tech(1, 'sumiu'), acquiredAtLevel: 1 }],
      choices: [{ setId: 'extinto', optionId: 'x' }],
    };
    const saved = staffClassPicks(
      kit,
      {
        techniques: [...stored.techniques, tech(2, 'geral-2')],
        choices: stored.choices,
      },
      stored
    );
    assert.deepEqual(
      saved!.techniques!.map((t) => t.powerId),
      ['sumiu', 'geral-2']
    );
    assert.deepEqual(saved!.choices, stored.choices);
    // Moved to another slot, or typed anew, it is a new entry.
    assert.throws(
      () => staffClassPicks(kit, { techniques: [tech(2, 'sumiu')] }, stored),
      /inexistente/
    );
    assert.throws(
      () =>
        staffClassPicks(
          kit,
          { choices: [{ setId: 'extinto', optionId: 'y' }] },
          stored
        ),
      /não existe/
    );
  });

  await test('staff archetype swap shows the real reasons', async () => {
    Object.assign(sheet, {
      level: 3,
      archetype: { slug: 'livre' },
    });
    const options = (await getKitStaffOptions(PLAYER_ID, admin))!.archetypes;
    assert.doesNotMatch(JSON.stringify(options), /já foi escolhido/);
    assert.equal(options.find((a) => a.id === 'livre')!.eligible, true);
    assert.equal(options.find((a) => a.id === 'anao')!.eligible, false);
  });

  await test('an edit draft makes no swap of what stayed', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({
      archetypeId: 'livre',
      choices: elements,
      retrain: [retrained[0], retrained[1], tech(2, 'exclusiva')],
    });
    const plan = (await getSealedPlan(
      PLAYER_ID,
      3,
      admin
    )) as unknown as IKitLevelPlan;
    const draft = initialDraft(plan, true);
    assert.deepEqual(Object.values(draft.swaps), [
      { powerId: 'exclusiva', option: undefined },
    ]);
  });

  await test('a kept draft is judged against the plan', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const read = async () =>
      (await getLevelPlan(PLAYER_ID, owner)) as unknown as IKitLevelPlan;
    const before = await read();
    const kept = {
      ...initialDraft(before, false),
      archetypeId: 'livre',
      swaps: { 0: { powerId: 'geral-5' } },
    };
    assert.equal(reconcileDraft(before, kept, false).archetypeId, 'livre');
    // The archetype is taken elsewhere.
    Object.assign(sheet, { level: 2, archetype: { slug: 'livre' } });
    const after = reconcileDraft(await read(), kept, false);
    assert.equal(after.archetypeId, null);
    assert.deepEqual(after.swaps, {});
  });

  await test('edit of a level whose technique left the class', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const all = kit.powers;
    kit.powers = all.filter((p) => p.id !== 'geral-2');
    try {
      const plan = (await getSealedPlan(
        PLAYER_ID,
        2,
        admin
      )) as unknown as IKitLevelPlan;
      const draft = initialDraft(plan, true);
      assert.equal(
        reconcileDraft(plan, draft, true).picks[0].powerId,
        'geral-2'
      );
      await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
      assert.ok(picks().techniques.some((t) => t.powerId === 'geral-2'));
      // Anything the lock does not hold still has to exist.
      await refused(
        () => edit(2, { ...fixed, techniques: [tech(2, 'nenhuma')] }),
        /Técnica inexistente/
      );
    } finally {
      kit.powers = all;
    }
  });

  // ── Energy die of the archetype ──────────────────────────

  /** The fixture kit with `livre` turning Chi into a d12 from level 3. */
  const steel = structuredClone(kit);
  steel.archetypes.find((a) => a.id === 'livre')!.energy = [
    { pool: 'chi', die: 'd12', attribute: 'con', fromLevel: 3 },
  ];

  type TRec = { roll?: number; die?: number } | 'fixed' | null;
  /** Levels 2 up to `level`; `of` says what each one recorded. */
  const chiState = (
    level: number,
    archetypeSlug: string | null,
    con = 10,
    of: (level: number) => TRec = () => 'fixed'
  ): IKitState => {
    const locks = Array.from({ length: level - 1 }, (_, i) => {
      const rec = of(i + 2);
      if (!rec)
        return {
          level: i + 2,
          status: 'sealed',
          hp: {},
          choices: {},
          undo: {},
        };
      const die = rec === 'fixed' ? undefined : rec.die;
      const roll = rec === 'fixed' ? undefined : rec.roll;
      const base = roll ?? (die ?? 8) / 2;
      return {
        level: i + 2,
        status: 'sealed',
        hp: { conMod: Math.floor((con - 10) / 2) },
        choices: {},
        undo: {},
        energy: {
          mode: roll ? 'roll' : 'fixed',
          base,
          ...(die ? { die } : {}),
          levelGain: Math.max(1, base + Math.floor((con - 10) / 2)),
        },
      };
    }) as unknown as ILevelLock[];
    return {
      level,
      archetypeSlug,
      picks: {},
      talents: [],
      stats: { con: { base: con, total: con } },
      chi: { current: 0, max: 0 },
      skills: [],
      locks,
    };
  };
  const maxOf = (state: IKitState) =>
    rebalancePools(steel, { ...state, chi: undefined }, state).chi!.max;
  const withMax = (state: IKitState, max = maxOf(state), current = max) => ({
    ...state,
    chi: { max, current },
  });
  const swap = (state: IKitState, archetypeSlug: string | null) =>
    shiftEnergyMax(steel, state, { ...state, archetypeSlug });

  await test('Chi d12: the narrator table, never added to current', () => {
    for (const [level, extra] of [
      [3, 2],
      [6, 8],
      [10, 16],
      [15, 26],
      [20, 36],
    ]) {
      const before = withMax(chiState(level, null), undefined, 1);
      const after = swap(before, 'livre');
      assert.deepEqual(after.chi, {
        max: before.chi.max + extra,
        current: 1,
      });
    }
    assert.equal(maxOf(chiState(2, 'livre')), maxOf(chiState(2, null)));
  });

  await test('Chi d12: rolled, fixed and unrecorded levels mixed', () => {
    const recs: Record<number, TRec> = {
      2: { roll: 7 },
      3: 'fixed',
      4: { roll: 1 },
      5: { roll: 11, die: 12 },
      6: null,
    };
    const of = (l: number) => recs[l];
    // CON +2: 10 + 9 + (6+2) + (3+2) + 13 + 8
    assert.equal(maxOf(chiState(6, 'livre', 14, of)), 53);
    // Without it: 10 + 9 + 6 + 3 + (8+2) + 6
    assert.equal(maxOf(chiState(6, null, 14, of)), 44);
    // CON -5: 3 + 2 + (1+2) + (1+2) + 6 + 1
    assert.equal(maxOf(chiState(6, 'livre', 1, of)), 18);
    // The d12 roll back on a d8 never gives less than 1.
    assert.equal(maxOf(chiState(6, null, 1, of)), 3 + 2 + 1 + 1 + 3 + 1);
  });

  await test('Chi d12: CON is retroactive once, the +2 never repeats', () => {
    for (const slug of [null, 'livre']) {
      const state = withMax(chiState(6, slug));
      const stats = { con: { base: 14, total: 14 } };
      const up = conEditPools(steel, state, stats).chi!;
      assert.equal(up.max, state.chi.max + 6 * 2);
      const back = conEditPools(
        steel,
        { ...state, stats, chi: up },
        state.stats
      );
      assert.equal(back.chi!.max, state.chi.max);
    }
    // Rebalancing a state against itself moves nothing.
    const state = withMax(chiState(6, 'livre'));
    assert.deepEqual(rebalancePools(steel, state, state).chi, state.chi);
  });

  await test('Chi d12: remove and take again, adjustment kept', () => {
    const base = chiState(10, null);
    const adjusted = withMax(base, maxOf(base) + 3);
    let state: IKitState = adjusted;
    for (let i = 0; i < 3; i += 1) {
      state = swap(state, 'livre');
      assert.equal(state.chi!.max, adjusted.chi.max + 16);
      state = swap(state, null);
      assert.equal(state.chi!.max, adjusted.chi.max);
    }
  });

  await test('Chi d12: late archetype raises the maximum only', () => {
    const before = withMax(chiState(5, null), undefined, 5);
    const after = takeLateArchetype(
      steel,
      before,
      {},
      {
        archetypes: new Set(steel.archetypes.map((a) => a.id)),
        powers: new Set(steel.powers.map((p) => p.id)),
      },
      { archetypeId: 'livre', choices: elements }
    );
    assert.deepEqual(after.chi, { max: before.chi.max + 6, current: 5 });
    // The locks keep what each die gave; the +2 is not written anywhere.
    assert.deepEqual(
      after.locks.map((l) => l.energy),
      before.locks.map((l) => l.energy)
    );
  });

  const withSteel = async (fn: () => Promise<void>) => {
    const archetype = kit.archetypes.find((a) => a.id === 'livre')!;
    archetype.energy = steel.archetypes.find((a) => a.id === 'livre')!.energy;
    try {
      await fn();
    } finally {
      delete archetype.energy;
    }
  };

  await test('Chi d12: taken at the seal of 3, no extra +2', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const at2 = chi().max;
      await seal({ archetypeId: 'livre', choices: elements });
      assert.equal(chi().max, at2 + 6 + 2);
      assert.equal(chi().current, 10);
      assert.deepEqual(
        [locks()[1].energy!.die, locks()[1].energy!.base],
        [12, 6]
      );
    }));

  await test('Chi d12: a stored d8 roll still binds and is converted', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const at2 = chi().max;
      const roll = await rollEnergy(PLAYER_ID, owner);
      assert.equal(roll.die, 8);
      const take = { archetypeId: 'livre', choices: elements };
      await refused(() => seal(take), /definitivo/);
      const rolled = { ...take, energy: { mode: 'roll' as const } };
      await seal(rolled);
      const max = at2 + roll.result + 2 + 2;
      assert.equal(chi().max, max);
      assert.equal(locks()[1].energy!.levelGain, roll.result + 2);
      assert.equal(locks()[1].energy!.die, undefined);

      // Without the archetype the same roll is worth its own face again.
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      assert.equal(chi().max, at2);
      await seal({ energy: { mode: 'roll' } });
      assert.equal(chi().max, max - 2);
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal(rolled);
      assert.equal(chi().max, max);
    }));

  await test('Chi d12: the draft archetype gives the die, if it may be taken', () =>
    withSteel(async () => {
      await refused(
        () => rollEnergy(PLAYER_ID, owner, undefined, 'livre'),
        /não pode ser escolhido/
      );
      await seal({ techniques: [tech(2, 'geral-2')] });
      for (const id of ['anao', 'nada']) {
        await refused(
          () => rollEnergy(PLAYER_ID, owner, undefined, id),
          /não pode ser escolhido/
        );
      }
      const plan = (await getLevelPlan(
        PLAYER_ID,
        owner,
        'livre'
      )) as unknown as IKitLevelPlan;
      assert.deepEqual([plan.energy!.die, plan.energy!.retro], [12, undefined]);
      const roll = await rollEnergy(PLAYER_ID, owner, undefined, 'livre');
      assert.equal(roll.die, 12);
    }));

  await test('Chi d12: a sheet with an archetype ignores the one sent', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({ archetypeId: 'feral' });
      const roll = await rollEnergy(PLAYER_ID, owner, undefined, 'livre');
      assert.equal(roll.die, 8);
    }));

  await test('Chi d12: plan preview, late choice and staff changes', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({});
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      const max = chi().max;

      const plan = (await getLevelPlan(
        PLAYER_ID,
        owner,
        'livre'
      )) as unknown as IKitLevelPlan;
      // Levels 3 and 4 are concluded.
      assert.deepEqual([plan.energy!.die, plan.energy!.retro], [12, 4]);

      const pending = await getKitPending(PLAYER_ID, owner);
      const option = pending!.archetype!.options.find((o) => o.id === 'livre');
      assert.deepEqual(option!.chiMax, { from: max, to: max + 4 });

      chi().current = 3;
      await chooseLateArchetype(
        PLAYER_ID,
        { archetypeId: 'livre', choices: elements, updatedAt: sheet.updatedAt },
        owner
      );
      assert.deepEqual(chi(), { max: max + 4, current: 3 });

      const change = async (data: Doc) => {
        await applyKitConPools(sheet, data);
        return data.chi as { max: number; current: number };
      };
      assert.deepEqual(await change({ archetype: null }), {
        max,
        current: 3,
      });
      assert.equal((await change({ archetype: { slug: 'feral' } })).max, max);
      assert.equal(
        (await change({ archetype: null, chi: { max: 99, current: 3 } })).max,
        99
      );
      assert.equal(await change({ archetype: { slug: 'livre' } }), undefined);
      const data: Doc = { archetype: null };
      await applyKitConPools(sheet, data);
      assert.equal(data.combat, undefined);

      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      assert.equal(sheet.archetype, null);
    }));

  await test('Chi d12: a converted result never passes the die', () => {
    const of = (l: number): TRec => (l === 3 ? { roll: 12, die: 12 } : 'fixed');
    // 8 + 4 + the d12 result capped at 8.
    assert.equal(maxOf(chiState(3, null, 10, of)), 20);
    // CON applies after the cap.
    assert.equal(maxOf(chiState(3, null, 14, of)), 26);
    const mean = (from: number, to: number) =>
      Array.from({ length: from }, (_, i) =>
        convertedGain(i + 1, from, to, 0)
      ).reduce((a, b) => a + b) / from;
    assert.deepEqual([mean(12, 8), mean(8, 12)], [4.5, 6.5]);
  });

  await test('Chi d12: reopening after a late archetype keeps the current', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({});
      const { current, max } = chi();
      await chooseLateArchetype(
        PLAYER_ID,
        { archetypeId: 'livre', choices: elements, updatedAt: sheet.updatedAt },
        owner
      );
      assert.deepEqual(chi(), { current, max: max + 2 });

      // An edit with the same choices moves no point either.
      await edit(3, { ...fixed, archetypeId: 'livre', choices: elements });
      assert.deepEqual(chi(), { current, max: max + 2 });

      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      assert.equal(chi().current, current);
    }));

  await test('Chi d12: a stored roll comes back whatever the draft says', () =>
    withSteel(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const first = await rollEnergy(PLAYER_ID, owner, undefined, 'livre');
      const again = await rollEnergy(PLAYER_ID, owner, undefined, 'nada');
      assert.deepEqual(
        [again.result, again.die, again.alreadyRolled],
        [first.result, 12, true]
      );
    }));

  // ── Mana of the archetype ────────────────────────────────

  /** `feral` gives a d4/INT reserve from level 3. */
  const withMana = async (fn: () => Promise<void>) => {
    const archetype = kit.archetypes.find((a) => a.id === 'feral')!;
    archetype.energy = [
      { pool: 'mana', die: 'd4', attribute: 'int', fromLevel: 3 },
    ];
    (sheet.playerStats as Doc).int = { base: 16, total: 16 };
    try {
      await fn();
    } finally {
      delete archetype.energy;
    }
  };
  const mana = () => sheet.mana as { current: number; max: number };
  const take = { archetypeId: 'feral' };
  const level4 = {
    attributes: { str: 2 },
    talentKeys: ['alerta'],
    mana: { mode: 'fixed' as const },
  };
  const to3 = async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal(take);
  };
  const plain3 = async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
  };
  const late = () =>
    chooseLateArchetype(
      PLAYER_ID,
      { ...take, updatedAt: sheet.updatedAt },
      owner
    );
  const staffSave = async (data: Doc) => {
    await applyKitConPools(sheet, data);
    Object.assign(sheet, structuredClone(data), {
      updatedAt: new Date(++clock),
    });
    return data;
  };
  const intOf = (total: number) => ({
    playerStats: {
      ...(sheet.playerStats as Doc),
      int: { base: total, total },
    },
  });

  await test('Mana: first level is die + INT, then the half', () =>
    withMana(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      assert.equal(sheet.mana, undefined);
      await refused(() => rollMana(PLAYER_ID, owner), /dado de Mana/);
      await seal(take);
      assert.deepEqual(mana(), { max: 7, current: 7 });
      const chiAt3 = chi().max;
      mana().current = 2;
      await refused(
        () => seal({ attributes: { str: 2 }, talentKeys: ['alerta'] }),
        /Mana: escolha/
      );
      await seal(level4);
      // A level raises only the maximum, of Mana and of Chi.
      assert.deepEqual(mana(), { max: 12, current: 2 });
      assert.deepEqual(chi(), { max: chiAt3 + 6, current: 10 });
      assert.deepEqual(
        locks().map((l) => l.mana?.levelGain),
        [undefined, 7, 5]
      );
    }));

  await test('Mana: a stored roll binds; never below 1 per level', () =>
    withMana(async () => {
      (sheet.playerStats as Doc).int = { base: 1, total: 1 };
      await to3();
      assert.deepEqual(mana(), { max: 1, current: 1 });
      const roll = await rollMana(PLAYER_ID, owner);
      assert.equal(roll.die, 4);
      await refused(() => seal(level4), /definitivo/);
      await seal({ ...level4, mana: { mode: 'roll' } });
      assert.deepEqual(mana(), { max: 2, current: 1 });
    }));

  await test('Mana: INT is retroactive on levels 3+ only', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      mana().current = 4;
      await staffSave(intOf(20));
      assert.deepEqual(mana(), { max: 16, current: 4 });
      await staffSave(intOf(10));
      assert.deepEqual(mana(), { max: 6, current: 4 });
      // A typed value wins.
      await staffSave({ ...intOf(16), mana: { max: 30, current: 4 } });
      assert.deepEqual(mana(), { max: 30, current: 4 });
    }));

  await test('Mana: INT raised by the level itself', () =>
    withMana(async () => {
      (sheet.playerStats as Doc).int = { base: 15, total: 15 };
      await to3();
      assert.equal(mana().max, 6);
      await seal({ ...level4, attributes: { int: 1, str: 1 } });
      // Level 3 goes to 4 + 3 and level 4 gives 2 + 3, all of it maximum only.
      assert.deepEqual(mana(), { max: 12, current: 6 });
    }));

  await test('Mana: late archetype gives the concluded levels, full', () =>
    withMana(async () => {
      await plain3();
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      const pending = await getKitPending(PLAYER_ID, owner);
      const option = pending!.archetype!.options.find((o) => o.id === 'feral');
      assert.deepEqual(option!.mana, {
        from: 0,
        to: 12,
        die: 4,
        attribute: 'int',
        mod: 3,
        fromLevel: 3,
      });
      const plan = (await getLevelPlan(
        PLAYER_ID,
        owner,
        'feral'
      )) as unknown as IKitLevelPlan;
      assert.deepEqual(
        [plan.mana!.die, plan.mana!.first, plan.mana!.retro],
        [4, false, 12]
      );
      await late();
      assert.deepEqual(mana(), { max: 12, current: 12 });
      // Reopening the level that took it removes the reserve, not its memory.
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      assert.equal(sheet.mana, null);
      assert.deepEqual(sheet.reserveHeld, { mana: 12 });
    }));

  await test('Mana: a roll of a level sealed without it still counts', () =>
    withMana(async () => {
      await plain3();
      const roll = await rollMana(PLAYER_ID, owner, undefined, 'feral');
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      assert.equal(sheet.mana, undefined);
      await late();
      assert.equal(mana().max, 7 + roll.result + 3);
      assert.equal(mana().current, mana().max);
    }));

  await test('Mana: no roll on the first level', () =>
    withMana(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const plan = (await getLevelPlan(
        PLAYER_ID,
        owner,
        'feral'
      )) as unknown as IKitLevelPlan;
      assert.deepEqual([plan.mana!.first, plan.mana!.retro], [true, undefined]);
      await refused(
        () => rollMana(PLAYER_ID, owner, undefined, 'feral'),
        /dado de Mana/
      );
    }));

  await test('Mana: reopening and sealing again returns nothing spent', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      mana().current = 1;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      // The level put no point in the reserve, so none is taken back.
      assert.deepEqual(mana(), { max: 7, current: 1 });
      // The reserve goes with level 3; what was spent is remembered.
      mana().current = 3;
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      assert.equal(sheet.mana, null);
      await seal(take);
      assert.deepEqual(mana(), { max: 7, current: 3 });
    }));

  await test('Mana: spent stays spent across a reseal without the archetype', () =>
    withMana(async () => {
      await to3();
      mana().current = 2;
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal({});
      assert.equal(sheet.mana, null);
      // The debt survives another reopening and reseal of the same level.
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal({});
      await late();
      assert.deepEqual(mana(), { max: 7, current: 2 });
      assert.equal(sheet.reserveHeld, null);
    }));

  await test('Mana: spent stays spent when a late archetype is retaken', () =>
    withMana(async () => {
      await plain3();
      await late();
      mana().current = 3;
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal({});
      await late();
      assert.deepEqual(mana(), { max: 7, current: 3 });
      // Paid once: the next level only raises the maximum.
      await seal(level4);
      assert.deepEqual(mana(), { max: 12, current: 3 });
    }));

  await test('Mana: retaken late while the level that took it is open', () =>
    withMana(async () => {
      await plain3();
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      await late();
      mana().current = 2;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      await late();
      assert.deepEqual(mana(), { max: 7, current: 2 });
      await seal(level4);
      assert.deepEqual(mana(), { max: 12, current: 2 });
    }));

  await test('Mana: edit of a level, and of one without a record', () =>
    withMana(async () => {
      await plain3();
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      await late();
      mana().current = 5;
      await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
      assert.deepEqual(mana(), { max: 12, current: 5 });
      const four = {
        ...fixed,
        attributes: { str: 2 },
        talentKeys: ['alerta'],
      };
      await edit(4, { ...four, ...take });
      assert.deepEqual(mana(), { max: 12, current: 5 });
      // An edit that drops the archetype drops the reserve, and taking it
      // again does not fill it.
      await edit(4, four);
      assert.equal(sheet.mana, null);
      await edit(4, { ...four, ...take });
      assert.deepEqual(mana(), { max: 12, current: 5 });
    }));

  await test('Mana: staff removes, retakes and changes class', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      await rollMana(PLAYER_ID, owner);
      await staffSave({ archetype: null });
      assert.equal(sheet.mana, null);
      assert.equal(locks()[2].mana!.levelGain, 5);
      assert.equal(rolls.mana.size, 1);
      // Taken again, it holds what it held: nothing is filled.
      await staffSave({ archetype: { slug: 'feral' } });
      assert.deepEqual(mana(), { max: 12, current: 7 });
      // An echo of the reserve goes with the class; a new value stays.
      const gone = await staffSave({ classId: null, mana: { ...mana() } });
      assert.equal(gone.mana, null);
      Object.assign(sheet, { classId: KIT_ID, mana: { max: 12, current: 9 } });
      const typed = await staffSave({
        archetype: null,
        mana: { max: 3, current: 3 },
      });
      assert.deepEqual(typed.mana, { max: 3, current: 3 });
    }));

  await test('Mana: public read, without it under a reserved archetype', () => {
    const doc = { mana: { max: 7, current: 2 }, archetype: { slug: 'x' } };
    assert.deepEqual(redactPlayer(doc, false).mana, doc.mana);
    assert.equal(redactPlayer(doc, false, new Set(['x'])).mana, undefined);
  });

  await test('a reserved archetype leaks nothing through public reads', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      mana().current = 1;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      await seal(level4);
      const archetype = kit.archetypes.find((a) => a.id === 'feral')!;
      const status = archetype.status;
      // Names in summaries are left out at seal time (hidden pieces are never
      // named), so only the structured records are checked here.
      const leaks = /"slug":"feral"|"mana"|manaOwed|manaDebt|"energy"|"die"/;
      try {
        const shown = await getPlayerById(PLAYER_ID);
        assert.deepEqual(shown!.mana, mana());
        archetype.status = 'reserved';
        const embed = await getPlayerById(PLAYER_ID);
        assert.doesNotMatch(
          JSON.stringify([embed!.archetype, embed!.mana, embed!.levelLocks]),
          leaks
        );
        assert.ok(embed!.novelties!.every((n) => n.key !== 'mana'));
        assert.equal(embed!.levelLocks!.length, locks().length);
        const app = redactPlayer(sheet, false, new Set(['feral'])) as Doc;
        assert.doesNotMatch(
          JSON.stringify([app.archetype, app.mana, app.levelLocks]),
          leaks
        );
        const staff = redactPlayer(sheet, true, new Set(['feral'])) as Doc;
        assert.deepEqual(staff.mana, sheet.mana);
      } finally {
        archetype.status = status;
      }
    }));

  await test('Mana: archetype removed and taken again, never refilled', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      mana().current = 3;
      for (let i = 0; i < 3; i += 1) {
        await staffSave({ archetype: null });
        assert.equal(sheet.mana, null);
        await staffSave({ archetype: { slug: 'feral' } });
        assert.deepEqual(mana(), { max: 12, current: 3 });
      }
      // Lost by a reopening, sealed without it, taken back later.
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal({});
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      assert.equal(sheet.mana, null);
      await late();
      assert.deepEqual(mana(), { max: 12, current: 3 });
    }));

  await test('Mana: a full reserve survives the two levels being open', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      mana().current = 12;
      for (let i = 0; i < 2; i += 1) {
        await reopenLevel(PLAYER_ID, 4, 'teste', admin);
        await reopenLevel(PLAYER_ID, 3, 'teste', admin);
        await seal(take);
        await seal(level4);
        assert.deepEqual(mana(), { max: 12, current: 12 });
      }
      // With another attribute at the level: the maximum follows the choice.
      mana().current = 9;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      await seal({ ...level4, attributes: { int: 2 } });
      assert.equal(mana().current, 9);
      assert.ok(mana().max > 12);
    }));

  // ── Chi on another attribute ─────────────────────────────

  /** `feral` swaps CON for WIS and raises the d8 to a d10 from level 3. */
  const withWisChi = async (fn: () => Promise<void>) => {
    const archetype = kit.archetypes.find((a) => a.id === 'feral')!;
    archetype.energy = [
      { pool: 'chi', die: 'd10', attribute: 'wis', fromLevel: 3 },
    ];
    (sheet.playerStats as Doc).wis = { base: 16, total: 16 };
    try {
      await fn();
    } finally {
      delete archetype.energy;
    }
  };
  const statOf = (key: string, total: number) => ({
    playerStats: {
      ...(sheet.playerStats as Doc),
      [key]: { base: total, total },
    },
  });

  await test('Chi: the example of the document gives 20', () => {
    const doc: IClassKit = structuredClone(kit);
    doc.energyDie = 'd6 (Chi)';
    doc.archetypes.find((a) => a.id === 'feral')!.energy = [
      { pool: 'chi', die: 'd8', attribute: 'wis', fromLevel: 3 },
    ];
    const stats = {
      con: { base: 14, total: 14 },
      wis: { base: 16, total: 16 },
    };
    // Level 1 is 6 + 2, levels 2 and 3 the half of a d6 + CON.
    const state = {
      level: 3,
      stats,
      chi: { current: 18, max: 18 },
      locks: [],
      archetypeSlug: null,
    } as unknown as IKitState;
    const taken = shiftEnergyMax(doc, state, {
      ...state,
      archetypeSlug: 'feral',
    });
    assert.deepEqual(taken.chi, { max: 20, current: 18 });
  });

  await test('Chi: the level and the staff edit follow the attribute', () =>
    withWisChi(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      assert.equal(chi().max, 16);
      await seal({ archetypeId: 'feral' });
      // 10 + 6 and then 5 + 3 of WIS, on the maximum only.
      assert.deepEqual(chi(), { max: 24, current: 10 });
      assert.equal(locks()[1].energy!.levelGain, 8);
      // An edit that changes nothing moves no point.
      chi().current = 10;
      await edit(3, { ...fixed, archetypeId: 'feral' });
      assert.deepEqual(chi(), { max: 24, current: 10 });
      await staffSave(statOf('wis', 20));
      assert.equal(chi().max, 26);
      // CON only counts for levels 1 and 2.
      await staffSave(statOf('con', 18));
      assert.equal(chi().max, 30);
      await staffSave({ archetype: null });
      // Back to the d8 on CON: 12 + 8 + 8.
      assert.equal(chi().max, 28);
      await staffSave({ archetype: { slug: 'feral' } });
      assert.equal(chi().max, 30);
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      assert.equal(chi().max, 20);
    }));

  await test('Chi: a late archetype converts the roll and takes WIS', () =>
    withWisChi(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const roll = await rollEnergy(PLAYER_ID, owner);
      await seal({ energy: { mode: 'roll' } });
      assert.equal(chi().max, 16 + roll.result + 2);
      await late();
      assert.equal(chi().max, 16 + Math.min(10, roll.result + 1) + 3);
    }));

  // ── Reopen and seal again: the reserves come back as they were ──

  const sameAgain = async (level: number, choices: () => Promise<unknown>) => {
    await reopenLevel(PLAYER_ID, level, 'teste', admin);
    await choices();
  };

  await test('Mana: reopen and reseal returns the reserve exactly', () =>
    withMana(async () => {
      await to3();
      await seal(level4);
      for (const current of [12, 10, 7, 5, 0]) {
        mana().current = current;
        for (let i = 0; i < 3; i += 1) {
          await sameAgain(4, () => seal(level4));
          assert.deepEqual(mana(), { max: 12, current }, `${current}, ${i}`);
        }
      }
      // What is spent while the level is open stays spent.
      mana().current = 12;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      mana().current -= 5;
      await seal(level4);
      assert.deepEqual(mana(), { max: 12, current: 7 });
      // Two levels open at once: each gives back its own.
      mana().current = 12;
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      await seal(take);
      await seal(level4);
      assert.deepEqual(mana(), { max: 12, current: 12 });
    }));

  await test('Mana: a reserve the staff gave survives a reopen', () =>
    withMana(async () => {
      await plain3();
      await rollMana(PLAYER_ID, owner, undefined, 'feral');
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      // Given by the staff: reopening level 4 does not take it away.
      await staffSave({ archetype: { slug: 'feral' } });
      const { max } = mana();
      for (let i = 0; i < 2; i += 1) {
        mana().current = 6;
        await reopenLevel(PLAYER_ID, 4, 'teste', admin);
        assert.equal(mana().current, 6);
        await seal({ ...level4, mana: { mode: 'roll' } });
        assert.deepEqual(mana(), { max, current: 6 });
      }
    }));

  await test('Chi: a late Fantasma gains nothing by reopen and reseal', () =>
    withWisChi(async () => {
      Object.assign(sheet.playerStats as Doc, { con: { base: 10, total: 10 } });
      await plain3();
      for (const current of [0, 2, 10]) {
        chi().current = current;
        if (!sheet.archetype) await late();
        for (let i = 0; i < 3; i += 1) {
          await sameAgain(3, () => seal({ archetypeId: 'feral' }));
          assert.equal(chi().current, current, `${current}, ${i}`);
        }
        // Back to a sheet that takes the archetype late.
        await reopenLevel(PLAYER_ID, 3, 'teste', admin);
        await seal({});
      }
    }));

  await test('Chi: reseal without the late archetype returns what was held', () =>
    withWisChi(async () => {
      Object.assign(sheet.playerStats as Doc, { con: { base: 10, total: 10 } });
      await plain3();
      chi().current = 10;
      await late();
      await sameAgain(3, () => seal({}));
      assert.equal(chi().current, 10);
    }));

  await test('Chi: a full pool survives a level that raised CON', () =>
    withWisChi(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({});
      const four = { attributes: { con: 2 }, talentKeys: ['alerta'] };
      await seal(four);
      for (const current of [chi().max, 3, 0]) {
        chi().current = current;
        await sameAgain(4, () => seal(four));
        assert.equal(chi().current, current);
      }
    }));

  // ── The narrator's invariant ─────────────────────────────

  await test('12/30 reedited to a maximum of 34 is 12/34', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    Object.assign(chi(), { current: 12, max: 30 });
    await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
    assert.deepEqual(chi(), { max: 30, current: 12 });
    await applyKitConPools(sheet, {});
    const data: Doc = {
      playerStats: {
        ...(sheet.playerStats as Doc),
        con: { base: 18, total: 18 },
      },
    };
    await applyKitConPools(sheet, data);
    Object.assign(sheet, structuredClone(data));
    assert.deepEqual(chi(), { max: 34, current: 12 });
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.deepEqual(chi(), { max: 34, current: 12 });
    assert.equal(sheet.reserveHeld ?? null, null);
  });

  await test('many cycles, two open levels, spending while open', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    const max = chi().max;
    for (const current of [max, max - 3, 2, 0]) {
      chi().current = current;
      for (let i = 0; i < 3; i += 1) {
        await reopenLevel(PLAYER_ID, 3, 'teste', admin);
        await reopenLevel(PLAYER_ID, 2, 'teste', admin);
        await seal({ techniques: [tech(2, 'geral-2')] });
        await seal({});
        assert.deepEqual(chi(), { max, current }, `${current}, ${i}`);
      }
    }
    chi().current = max;
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    chi().current -= 4;
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    assert.deepEqual(chi(), { max, current: max - 4 });
  });

  await test('different choices: a lower maximum clamps at the end', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await seal({ attributes: { con: 2 }, talentKeys: ['alerta'] });
    const max = chi().max;
    chi().current = max;
    await reopenLevel(PLAYER_ID, 4, 'teste', admin);
    await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
    assert.ok(chi().max < max);
    assert.equal(chi().current, chi().max);
    // What was cut for good does not come back with the old choice.
    const low = chi().max;
    await reopenLevel(PLAYER_ID, 4, 'teste', admin);
    await seal({ attributes: { con: 2 }, talentKeys: ['alerta'] });
    assert.deepEqual(chi(), { max, current: low });
  });

  await test('a value the staff typed while a level is open wins', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    chi().current = chi().max;
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.ok((sheet.reserveHeld as { chi: number }).chi > 0);
    const data: Doc = { chi: { ...chi(), current: 3 } };
    await applyKitConPools(sheet, data);
    Object.assign(sheet, structuredClone(data));
    await seal({});
    assert.equal(chi().current, 3);
  });

  await test('a Chi the staff removed is not refilled', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    chi().current = 5;
    const data: Doc = { chi: { current: 0, max: 0 } };
    await applyKitConPools(sheet, data);
    assert.deepEqual(data.reserveHeld, { chi: 5 });
    Object.assign(sheet, structuredClone(data));
    await seal({});
    assert.equal(chi().current, 5);
  });

  const pools = () => ({
    chi: sheet.chi,
    held: sheet.reserveHeld ?? null,
  });

  await test('Chi removed and given back by the staff: same points', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    Object.assign(chi(), { current: 12, max: 30 });
    await staffSave({ chi: { current: 12, max: 0 } });
    // The points live in one place only.
    assert.deepEqual(pools(), {
      chi: { current: 0, max: 0 },
      held: { chi: 12 },
    });
    await staffSave({ chi: { current: 0, max: 0 } });
    await staffSave({ chi: { current: 0, max: 30 } });
    assert.deepEqual(pools(), { chi: { current: 12, max: 30 }, held: null });
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(chi().current, 12);
  });

  await test('a Chi left on a zero pool and also held is not doubled', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    sheet.chi = { current: 12, max: 0 };
    sheet.reserveHeld = { chi: 12 };
    await staffSave({ chi: { current: 12, max: 30 } });
    assert.deepEqual(pools(), { chi: { current: 12, max: 30 }, held: null });
  });

  await test('a smaller Chi given back clamps; a typed value wins', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    Object.assign(chi(), { current: 12, max: 30 });
    await staffSave({ chi: { current: 12, max: 0 } });
    await staffSave({ chi: { current: 0, max: 5 } });
    assert.deepEqual(pools(), { chi: { current: 5, max: 5 }, held: null });
    await staffSave({ chi: { current: 5, max: 0 } });
    await staffSave({ chi: { current: 3, max: 30 } });
    assert.deepEqual(pools(), { chi: { current: 3, max: 30 }, held: null });
  });

  await test('Chi given back while a level is open keeps the overflow', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    Object.assign(chi(), { current: 12, max: 30 });
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    await staffSave({ chi: { ...chi(), max: 0 } });
    await staffSave({ chi: { current: 0, max: 5 } });
    assert.deepEqual(pools(), {
      chi: { current: 5, max: 5 },
      held: { chi: 7 },
    });
  });

  await test('Mana removed and given back by hand: same points', () =>
    withMana(async () => {
      await to3();
      // The form's button writes 0 / 0 before the maximum is typed.
      for (const max of [20, 0]) {
        mana().current = 4;
        await staffSave({ mana: null });
        assert.deepEqual(sheet.reserveHeld, { mana: 4 });
        await staffSave({ mana: { current: 0, max } });
        if (!max) await staffSave({ mana: { current: 0, max: 20 } });
        assert.deepEqual(mana(), { current: 4, max: 20 });
        assert.equal(sheet.reserveHeld, null);
      }
      await staffSave({ mana: { current: 4, max: 0 } });
      assert.deepEqual(mana(), { current: 0, max: 0 });
      assert.deepEqual(sheet.reserveHeld, { mana: 4 });
      await staffSave({ mana: { current: 0, max: 20 } });
      assert.deepEqual(mana(), { current: 4, max: 20 });
      assert.equal(sheet.reserveHeld, null);
    }));

  await test('Mana kept by the staff while the archetype leaves is not held too', () =>
    withMana(async () => {
      await to3();
      mana().current = 4;
      await staffSave({ archetype: null, mana: { current: 4, max: 20 } });
      assert.deepEqual(mana(), { current: 4, max: 20 });
      assert.equal(sheet.reserveHeld ?? null, null);
    }));

  await test('what is held is never read out', () => {
    const doc = { reserveHeld: { mana: 3 } };
    for (const staff of [true, false]) {
      assert.equal(
        (redactPlayer(doc, staff) as Doc).reserveHeld,
        undefined,
        String(staff)
      );
    }
  });

  await test('Faith held by a reopened level returns on the reseal', async () => {
    kit.faith = { attribute: 'cha', base: 3, levelsPerPoint: 2, min: 3 };
    try {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({});
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      // A higher maximum gives nothing back: still the 3 of level 1.
      assert.deepEqual(sheet.faith, { current: 3 });
      sheet.faith = { current: 5 };
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      assert.deepEqual(sheet.faith, { current: 4 });
      assert.deepEqual(sheet.reserveHeld, { faith: 1 });
      await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
      assert.deepEqual(sheet.faith, { current: 5 });
      assert.equal(sheet.reserveHeld, null);

      // A value the staff typed while the level is open wins.
      await reopenLevel(PLAYER_ID, 4, 'teste', admin);
      const data: Doc = { faith: { current: 1 } };
      await applyKitConPools(sheet, data);
      assert.equal(data.reserveHeld, null);
    } finally {
      delete kit.faith;
    }
  });

  await test('editing a level drops the spells of the old Domain', async () => {
    const saved = kit.choiceSets;
    const set = { status: 'published' as const, pending: [], picks: [] };
    kit.choiceSets = [
      ...saved,
      {
        ...set,
        id: 'ordem',
        name: 'Ordem',
        optionsFrom: 'deific-orders',
        options: [],
      },
      {
        ...set,
        id: 'extra',
        name: 'Domínio adicional',
        powerId: 'geral-2',
        optionsFrom: 'deity-domains',
        options: [],
      },
    ];
    const ids = ['1', '2', '3'].map((n) => n.repeat(24));
    const slugs = ['do-sol', 'da-cura', 'da-staff'];
    fake(DeificOrderModel, 'find', () =>
      query([{ deitySlug: 'zz', classSlug: kit.slug, name: 'Ordem' }])
    );
    fake(DeificOrderModel, 'findOne', () => query({ grantedSpells: [] }));
    fake(DeityModel, 'find', () =>
      query([
        {
          slug: 'zz',
          name: 'zz',
          domains: [{ slug: 'sol' }, { slug: 'cura' }],
          favoriteWeapons: [],
        },
      ])
    );
    fake(DomainModel, 'find', (filter?: { slug: { $in: string[] } }) => {
      const all = [
        { slug: 'sol', name: 'Sol', grantedSpells: [{ spellSlug: 'do-sol' }] },
        {
          slug: 'cura',
          name: 'Cura',
          grantedSpells: [{ spellSlug: 'da-cura' }],
        },
      ];
      return query(
        filter ? all.filter((d) => filter.slug.$in.includes(d.slug)) : all
      );
    });
    fake(SpellModel, 'find', () =>
      query(slugs.map((slug, i) => ({ _id: ids[i], slug, name: slug })))
    );
    try {
      reset({
        classPicks: {
          ...(sheet.classPicks as Doc),
          choices: [{ setId: 'ordem', optionId: 'zz' }],
        },
        playerSpellcasting: {
          spellRefs: ids.map((spellId) => ({ spellId, prepared: true })),
        },
      });
      const domain = (option: string) => ({
        techniques: [{ ...tech(2, 'geral-2'), option }],
      });
      await seal(domain('sol'), admin);
      await editSealedLevel(
        PLAYER_ID,
        2,
        { ...fixed, ...domain('cura') },
        'teste',
        admin
      );
      // What neither Domain authorizes was the staff's addition: it stays.
      assert.deepEqual(
        (sheet.playerSpellcasting as { spellRefs: Doc[] }).spellRefs.map(
          (r) => r.spellId
        ),
        [ids[1], ids[2]]
      );
    } finally {
      kit.choiceSets = saved;
    }
  });

  /** 'livre' with its own Hit Die over the class's d10, as Mago de Batalha. */
  const withHitDie = async (fn: () => Promise<void>) => {
    const archetype = kit.archetypes.find((a) => a.id === 'livre')!;
    archetype.hitDie = 'd12';
    try {
      await fn();
    } finally {
      delete archetype.hitDie;
    }
  };

  await test('archetype Hit Die: every level, rolls kept', () =>
    withHitDie(async () => {
      rolls.hp.set(2, {
        rollId: 'r2',
        result: 3,
        die: 10,
        at: new Date(),
        byUsername: 'dono',
      });
      await seal({ techniques: [tech(2, 'geral-2')], hp: { mode: 'roll' } });
      assert.equal(hp(), 12 + 3 + 2);
      // The die of the level follows the draft: +2 on level 1, the roll stays.
      const plan = (await getLevelPlan(
        PLAYER_ID,
        owner,
        'livre'
      )) as unknown as IKitLevelPlan;
      assert.deepEqual([plan.hp.die, plan.hp.fixed, plan.hp.retro], [12, 6, 2]);
      await seal({ archetypeId: 'livre', choices: elements });
      assert.equal(hp(), 12 + 2 + (3 + 2) + (6 + 2));
      assert.equal(locks()[1].hp.base, 6);
      await reopenLevel(PLAYER_ID, 3, 'teste', admin);
      assert.equal(hp(), 12 + 3 + 2);
    }));

  await test('archetype Hit Die: late choice, swap and removal', () =>
    withHitDie(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      await seal({});
      const before = hp();
      assert.equal(before, 12 + 7 + 7);
      await chooseLateArchetype(
        PLAYER_ID,
        {
          archetypeId: 'livre',
          choices: elements,
          updatedAt: sheet.updatedAt,
        },
        owner
      );
      // d12: +2 on level 1 and +1 on each half.
      assert.equal(hp(), before + 4);
      const save: Doc = { archetype: null };
      await applyKitConPools(sheet, save);
      assert.equal((save.combat as { hp: { value: number } }).hp.value, before);
    }));

  await test('archetype Hit Die: the draft gives the die of the roll', () =>
    withHitDie(async () => {
      await seal({ techniques: [tech(2, 'geral-2')] });
      const roll = await rollHp(PLAYER_ID, owner, undefined, 'livre');
      assert.equal(roll.die, 12);
    }));

  console.log(`${passed} passed`);
}

main().then(() => process.exit(process.exitCode ?? 0));
